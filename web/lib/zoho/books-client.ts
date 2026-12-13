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

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Zoho-oauthtoken ${token}`,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(10000),
  });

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
