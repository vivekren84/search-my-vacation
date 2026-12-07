import crypto from "crypto";
import {
  RAAHI_MEMBERSHIP_TIERS,
  type MembershipTierConfig,
  type MembershipTierId,
} from "../../config/raahi-membership.config";

export interface SubscriptionRecord {
  id: string;
  customer_id: string;
  tier: MembershipTierId;
  status: "pending_payment" | "active" | "expired" | "cancelled";
  amount_inr: number;
  deal_audit_quota_total: number;
  deal_audit_quota_used: number;
  valid_from: string;
  valid_until: string | null;
  cashfree_order_id: string | null;
  cashfree_payment_id: string | null;
  gst_invoice_number: string | null;
  created_at: string;
}

export interface CreditLedgerRecord {
  id: string;
  customer_id: string;
  subscription_id: string | null;
  tier: string;
  credit_amount_inr: number;
  min_trip_value_inr: number;
  status: "available" | "redeemed" | "expired";
  redeemed_trip_id: string | null;
  expires_at: string;
  created_at: string;
}

export interface EffectiveMembershipSummary {
  activeTier: MembershipTierConfig;
  activeSubscription: SubscriptionRecord | null;
  dealAuditsRemaining: number;
  availableCreditsInr: number;
  credits: CreditLedgerRecord[];
  autoDowngradedFromExpired: boolean;
}

export function resolveEffectiveMembership(
  subscriptions: SubscriptionRecord[],
  credits: CreditLedgerRecord[],
  nowMs = Date.now()
): EffectiveMembershipSummary {
  let activeSub: SubscriptionRecord | null = null;
  let autoDowngradedFromExpired = false;

  for (const sub of subscriptions) {
    if (sub.status !== "active") continue;
    const isExpired = sub.valid_until ? Date.parse(sub.valid_until) <= nowMs : false;
    if (isExpired) {
      autoDowngradedFromExpired = true;
      continue;
    }
    if (!activeSub || sub.tier === "travel_club") {
      activeSub = sub;
      if (sub.tier === "travel_club") break;
    }
  }

  const normalizedCredits: CreditLedgerRecord[] = credits.map((c) => {
    if (c.status === "available" && Date.parse(c.expires_at) <= nowMs) {
      return { ...c, status: "expired" };
    }
    return c;
  });

  const availableCreditsInr = normalizedCredits
    .filter((c) => c.status === "available")
    .reduce((sum, c) => sum + c.credit_amount_inr, 0);

  if (!activeSub) {
    return {
      activeTier: RAAHI_MEMBERSHIP_TIERS.explorer_free,
      activeSubscription: null,
      dealAuditsRemaining: 0,
      availableCreditsInr,
      credits: normalizedCredits,
      autoDowngradedFromExpired,
    };
  }

  return {
    activeTier: RAAHI_MEMBERSHIP_TIERS[activeSub.tier],
    activeSubscription: activeSub,
    dealAuditsRemaining: Math.max(
      0,
      activeSub.deal_audit_quota_total - activeSub.deal_audit_quota_used
    ),
    availableCreditsInr,
    credits: normalizedCredits,
    autoDowngradedFromExpired,
  };
}

export function getCashfreeConfig() {
  const appId = process.env.CASHFREE_APP_ID?.trim() || "";
  const secretKey = process.env.CASHFREE_SECRET_KEY?.trim() || "";
  const env =
    process.env.CASHFREE_ENV?.trim().toLowerCase() === "production"
      ? "production"
      : "sandbox";
  const baseUrl =
    env === "production"
      ? "https://api.cashfree.com/pg"
      : "https://sandbox.cashfree.com/pg";
  return {
    configured: Boolean(appId && secretKey),
    appId,
    secretKey,
    env,
    baseUrl,
  };
}

export function verifyCashfreeWebhookSignature(params: {
  rawBody: string;
  timestamp: string;
  signature: string;
  secretKey: string;
}): boolean {
  if (!params.timestamp || !params.signature || !params.secretKey) return false;
  const signedPayload = `${params.timestamp}${params.rawBody}`;
  const expected = crypto
    .createHmac("sha256", params.secretKey)
    .update(signedPayload)
    .digest("base64");
  const expectedBuf = Buffer.from(expected, "utf8");
  const sigBuf = Buffer.from(params.signature, "utf8");
  if (expectedBuf.length !== sigBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, sigBuf);
}

export function generateGstInvoiceNumber(orderId: string): string {
  const suffix = orderId.replace(/[^A-Z0-9]/gi, "").slice(-6).toUpperCase();
  const ym = new Date().toISOString().slice(0, 7).replace("-", "");
  return `SMV-INV-${ym}-${suffix}`;
}

export async function activateSubscriptionByOrderId(params: {
  projectUrl: string;
  secretKey: string;
  orderId: string;
  paymentId: string;
  expectedCustomerId?: string;
}): Promise<{
  ok: boolean;
  alreadyActive?: boolean;
  invoiceNumber?: string;
  notFound?: boolean;
  forbidden?: boolean;
}> {
  const headers = {
    apikey: params.secretKey,
    Authorization: `Bearer ${params.secretKey}`,
    "Content-Type": "application/json",
  };

  const subRes = await fetch(
    `${params.projectUrl}/rest/v1/customer_subscriptions?cashfree_order_id=eq.${encodeURIComponent(params.orderId)}&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(6000) }
  );
  const subs: SubscriptionRecord[] = subRes.ok ? await subRes.json() : [];
  const sub = subs[0];
  if (!sub) return { ok: false, notFound: true };

  if (params.expectedCustomerId && sub.customer_id !== params.expectedCustomerId) {
    return { ok: false, forbidden: true };
  }

  if (sub.status === "active") {
    return {
      ok: true,
      alreadyActive: true,
      invoiceNumber: sub.gst_invoice_number ?? undefined,
    };
  }

  const tier = RAAHI_MEMBERSHIP_TIERS[sub.tier];
  const invoiceNo = generateGstInvoiceNumber(params.orderId);
  const nowIso = new Date().toISOString();

  await fetch(`${params.projectUrl}/rest/v1/customer_subscriptions?id=eq.${sub.id}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      status: "active",
      cashfree_payment_id: params.paymentId,
      gst_invoice_number: invoiceNo,
      valid_from: nowIso,
      valid_until: tier.validityDays
        ? new Date(Date.now() + tier.validityDays * 86_400_000).toISOString()
        : null,
      updated_at: nowIso,
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (tier.creditAmountInr > 0) {
    await fetch(`${params.projectUrl}/rest/v1/customer_credit_ledger`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        customer_id: sub.customer_id,
        subscription_id: sub.id,
        tier: tier.id,
        credit_amount_inr: tier.creditAmountInr,
        min_trip_value_inr: tier.minTripValueInr,
        status: "available",
        expires_at: new Date(
          Date.now() + tier.creditValidityDays * 86_400_000
        ).toISOString(),
      }),
      signal: AbortSignal.timeout(6000),
    });
  }

  return { ok: true, invoiceNumber: invoiceNo };
}
