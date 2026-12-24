/**
 * Zoho Books India (Standard Plan) REST API v3 Client (CRM-17-08)
 * Handles OAuth token refresh, Customer/Vendor upsert, Client Chain
 * (QT-XXXXX -> SO-XXXXX -> INV-XXXXX + Payment), and Vendor Chain
 * (PO-00332 -> BI-00332 + Vendor Payment), with safe dry-run queue fallback
 * when Zoho env vars are not yet provisioned.
 */

let cachedAccessToken: { token: string; expiresAtMs: number } | null = null;

export function getZohoConfig() {
  const clientId = process.env.ZOHO_CLIENT_ID?.trim() || "";
  const clientSecret = process.env.ZOHO_CLIENT_SECRET?.trim() || "";
  const refreshToken = process.env.ZOHO_REFRESH_TOKEN?.trim() || "";
  const organizationId = process.env.ZOHO_ORGANIZATION_ID?.trim() || "";
  const apiDomain = (process.env.ZOHO_API_DOMAIN || "https://www.zohoapis.in").replace(/\/+$/, "");
  const accountsDomain = (process.env.ZOHO_ACCOUNTS_DOMAIN || "https://accounts.zoho.in").replace(/\/+$/, "");

  const configured = Boolean(clientId && clientSecret && refreshToken && organizationId);
  return {
    configured,
    clientId,
    clientSecret,
    refreshToken,
    organizationId,
    apiDomain,
    accountsDomain,
  };
}

export function deriveBillNumberFromPo(poNumber: string, splitIndex?: number): string {
  const trimmed = (poNumber || "").trim();
  const base = trimmed.toUpperCase().startsWith("PO-")
    ? `BI-${trimmed.slice(3)}`
    : trimmed
      ? `BI-${trimmed}`
      : "BI-PENDING";
  if (typeof splitIndex === "number" && splitIndex >= 1) {
    return `${base}-${splitIndex}`;
  }
  return base;
}

async function getZohoAccessToken(): Promise<string | null> {
  const cfg = getZohoConfig();
  if (!cfg.configured) return null;

  if (cachedAccessToken && Date.now() < cachedAccessToken.expiresAtMs - 60_000) {
    return cachedAccessToken.token;
  }

  const form = new URLSearchParams({
    refresh_token: cfg.refreshToken,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    grant_type: "refresh_token",
  });

  const res = await fetch(`${cfg.accountsDomain}/oauth/v2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form.toString(),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) return null;

  cachedAccessToken = {
    token: data.access_token,
    expiresAtMs: Date.now() + Number(data.expires_in ?? 3600) * 1000,
  };
  return cachedAccessToken.token;
}

export async function zohoBooksRequest<T = Record<string, unknown>>(
  method: "GET" | "POST" | "PUT",
  path: string,
  body?: Record<string, unknown>
): Promise<{ ok: boolean; dryRun?: boolean; data?: T; error?: string }> {
  const cfg = getZohoConfig();
  if (!cfg.configured) {
    return {
      ok: false,
      dryRun: true,
      error: "Zoho Books credentials not configured yet (queued for sync).",
    };
  }

  const token = await getZohoAccessToken();
  if (!token) {
    return { ok: false, error: "Failed to refresh Zoho OAuth access token." };
  }

  const sep = path.includes("?") ? "&" : "?";
  const url = `${cfg.apiDomain}/books/v3${path}${sep}organization_id=${encodeURIComponent(cfg.organizationId)}`;

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Zoho-oauthtoken ${token}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(12000),
    });

    if (res.status === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      continue;
    }

    const json = (await res.json().catch(() => ({}))) as {
      code?: number;
      message?: string;
    } & T;
    if (!res.ok || (typeof json.code === "number" && json.code !== 0)) {
      return {
        ok: false,
        error: json.message || `Zoho API error (${res.status})`,
        data: json,
      };
    }
    return { ok: true, data: json };
  }
  return { ok: false, error: "Zoho API rate-limit retry exhausted." };
}

export async function fetchZohoList<T = Record<string, unknown>>(
  endpointPath: string,
  listKey: string,
  queryParams: Record<string, string> = {},
  maxPages = 5
): Promise<{ ok: boolean; dryRun?: boolean; items: T[]; error?: string }> {
  const cfg = getZohoConfig();
  if (!cfg.configured) {
    return { ok: true, dryRun: true, items: [] };
  }

  const allItems: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const qs = new URLSearchParams({ ...queryParams, page: String(page), per_page: "100" });
    const res = await zohoBooksRequest<Record<string, unknown>>("GET", `${endpointPath}?${qs.toString()}`);
    if (!res.ok) {
      return { ok: false, dryRun: res.dryRun, items: allItems, error: res.error };
    }
    const pageItems = Array.isArray(res.data?.[listKey]) ? (res.data[listKey] as T[]) : [];
    allItems.push(...pageItems);
    const pageContext = res.data?.page_context as { has_more_page?: boolean } | undefined;
    if (!pageContext?.has_more_page || pageItems.length === 0) break;
  }
  return { ok: true, items: allItems };
}

export async function fetchZohoDetail<T = Record<string, unknown>>(
  endpointPath: string,
  detailKey: string
): Promise<T | null> {
  const res = await zohoBooksRequest<Record<string, unknown>>("GET", endpointPath);
  if (!res.ok || !res.data) return null;
  return (res.data[detailKey] as T) ?? null;
}

export async function enqueueZohoSyncJob(params: {
  projectUrl: string;
  secretKey: string;
  idempotencyKey: string;
  entityType:
    | "contact"
    | "vendor"
    | "estimate"
    | "salesorder"
    | "invoice"
    | "customerpayment"
    | "purchaseorder"
    | "bill"
    | "vendorpayment";
  entityId: string;
  tripId?: string | null;
  payload: Record<string, unknown>;
  status?: "pending" | "succeeded" | "failed";
  lastError?: string | null;
  zohoResponse?: Record<string, unknown> | null;
}): Promise<void> {
  await fetch(`${params.projectUrl}/rest/v1/zoho_sync_queue`, {
    method: "POST",
    headers: {
      apikey: params.secretKey,
      Authorization: `Bearer ${params.secretKey}`,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates",
    },
    body: JSON.stringify({
      idempotency_key: params.idempotencyKey,
      entity_type: params.entityType,
      entity_id: params.entityId,
      trip_id: params.tripId ?? null,
      payload: params.payload,
      status: params.status || "pending",
      last_error: params.lastError ?? null,
      zoho_response: params.zohoResponse ?? null,
      updated_at: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});
}

export interface ZohoPrimaryBankSummary {
  ok: boolean;
  dryRun?: boolean;
  accountId?: string;
  accountName?: string;
  bankBalanceInr: number;
  zohoBooksBalanceInr: number;
  uncategorizedTransactions: number;
  feedsLastRefreshDate: string | null;
  syncedAtIso: string;
  warning?: string;
}

export async function fetchPrimaryZohoBankAccount(): Promise<ZohoPrimaryBankSummary> {
  const syncedAtIso = new Date().toISOString();
  const res = await zohoBooksRequest<{ bankaccounts?: Array<Record<string, unknown>> }>(
    "GET",
    "/bankaccounts"
  );

  if (!res.ok) {
    return {
      ok: false,
      dryRun: res.dryRun,
      bankBalanceInr: 0,
      zohoBooksBalanceInr: 0,
      uncategorizedTransactions: 0,
      feedsLastRefreshDate: null,
      syncedAtIso,
      warning: res.error || "Unable to fetch Zoho Books bank accounts.",
    };
  }

  const allAccounts = Array.isArray(res.data?.bankaccounts) ? res.data.bankaccounts : [];
  const activeBankAccounts = allAccounts.filter(
    (a) => a.is_active === true && String(a.account_type || "").toLowerCase() === "bank"
  );

  const envId = process.env.ZOHO_PRIMARY_BANK_ACCOUNT_ID?.trim();
  const envName = process.env.ZOHO_PRIMARY_BANK_ACCOUNT_NAME?.trim().toLowerCase();

  let selected: Record<string, unknown> | undefined;
  if (envId) {
    selected = activeBankAccounts.find((a) => String(a.account_id || "") === envId);
  }
  if (!selected && envName) {
    selected = activeBankAccounts.find(
      (a) => String(a.account_name || "").trim().toLowerCase() === envName
    );
  }
  if (!selected) {
    selected = activeBankAccounts.find((a) => a.is_primary_account === true);
  }
  if (!selected && activeBankAccounts.length === 1) {
    selected = activeBankAccounts[0];
  }

  if (!selected) {
    return {
      ok: false,
      bankBalanceInr: 0,
      zohoBooksBalanceInr: 0,
      uncategorizedTransactions: 0,
      feedsLastRefreshDate: null,
      syncedAtIso,
      warning:
        activeBankAccounts.length === 0
          ? "No active Zoho bank account found."
          : `Multiple active Zoho bank accounts (${activeBankAccounts.length}) found; set ZOHO_PRIMARY_BANK_ACCOUNT_ID.`,
    };
  }

  return {
    ok: true,
    accountId: String(selected.account_id || ""),
    accountName: String(selected.account_name || "SEARCHMYVACATION"),
    bankBalanceInr: Number(selected.bank_balance ?? 0),
    zohoBooksBalanceInr: Number(selected.bcy_balance ?? selected.balance ?? 0),
    uncategorizedTransactions: Number(selected.uncategorized_transactions ?? 0),
    feedsLastRefreshDate:
      typeof selected.feeds_last_refresh_date === "string" && selected.feeds_last_refresh_date
        ? selected.feeds_last_refresh_date
        : null,
    syncedAtIso,
  };
}

export interface PaidInvoiceOutputGstItem {
  invoiceId: string;
  invoiceNumber: string;
  date: string;
  status: string;
  totalInr: number;
  outputGstInr: number;
}

/**
 * CF-173-07: Output GST payable to government strictly from Zoho Books invoices
 * with status === "paid" (excludes draft, void, sent, partially_paid, overdue).
 */
export async function fetchPaidInvoiceOutputGst(): Promise<{
  ok: boolean;
  dryRun?: boolean;
  byInvoiceId: Record<string, PaidInvoiceOutputGstItem>;
  items: PaidInvoiceOutputGstItem[];
  error?: string;
}> {
  const res = await fetchZohoList<Record<string, unknown>>(
    "/invoices",
    "invoices",
    { status: "paid" },
    5
  );
  if (!res.ok) {
    return { ok: false, dryRun: res.dryRun, byInvoiceId: {}, items: [], error: res.error };
  }

  const byInvoiceId: Record<string, PaidInvoiceOutputGstItem> = {};
  const items: PaidInvoiceOutputGstItem[] = [];

  for (const inv of res.items) {
    const status = String(inv.status || "").trim().toLowerCase();
    if (status !== "paid") continue;

    const invoiceId = String(inv.invoice_id || "");
    if (!invoiceId) continue;

    const totalInr = Number(inv.total ?? 0);
    const rawTax =
      inv.tax_total !== undefined && inv.tax_total !== null
        ? Number(inv.tax_total)
        : Math.max(0, totalInr - Number(inv.sub_total ?? totalInr));
    const outputGstInr = Math.max(0, Math.round(rawTax * 100) / 100);

    const item: PaidInvoiceOutputGstItem = {
      invoiceId,
      invoiceNumber: String(inv.invoice_number || ""),
      date: String(inv.date || ""),
      status,
      totalInr,
      outputGstInr,
    };
    byInvoiceId[invoiceId] = item;
    items.push(item);
  }

  return { ok: true, dryRun: res.dryRun, byInvoiceId, items };
}
