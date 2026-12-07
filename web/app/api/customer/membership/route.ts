import { NextResponse } from "next/server";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  getCashfreeConfig,
  resolveEffectiveMembership,
  type CreditLedgerRecord,
  type SubscriptionRecord,
} from "@/lib/raahi/membership-service";
import { RAAHI_MEMBERSHIP_TIERS } from "@/config/raahi-membership.config";

export const runtime = "nodejs";

function headers(secretKey: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
  };
}

export async function GET() {
  const auth = await getAuthenticatedCustomerFromCookies();
  if (!auth) {
    return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  }

  const cashfree = getCashfreeConfig();
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({
      ok: true,
      summary: resolveEffectiveMembership([], []),
      tiers: RAAHI_MEMBERSHIP_TIERS,
      cashfreeConfigured: cashfree.configured,
      cashfreeEnv: cashfree.env,
    });
  }

  const [subsRes, creditsRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/customer_subscriptions?customer_id=eq.${auth.customerId}&order=created_at.desc`,
      { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/customer_credit_ledger?customer_id=eq.${auth.customerId}&order=created_at.desc`,
      { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
    ),
  ]);

  const subs: SubscriptionRecord[] = subsRes.ok ? await subsRes.json() : [];
  const credits: CreditLedgerRecord[] = creditsRes.ok ? await creditsRes.json() : [];

  return NextResponse.json({
    ok: true,
    summary: resolveEffectiveMembership(subs, credits),
    subscriptions: subs,
    tiers: RAAHI_MEMBERSHIP_TIERS,
    cashfreeConfigured: cashfree.configured,
    cashfreeEnv: cashfree.env,
  });
}
