import { NextResponse } from "next/server";
import {
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  RAAHI_MEMBERSHIP_TIERS,
  type MembershipTierId,
} from "@/config/raahi-membership.config";
import {
  generateGstInvoiceNumber,
  getCashfreeConfig,
} from "@/lib/raahi/membership-service";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

export async function POST(request: Request) {
  const auth = await getAuthenticatedCustomerFromCookies();
  if (!auth) {
    return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database unavailable" }, { status: 500 });
  }

  const body = (await request.json()) as { tier?: MembershipTierId; sandboxDemoActivate?: boolean };
  const tierId = body.tier;
  if (!tierId || (tierId !== "blueprint_pass" && tierId !== "travel_club")) {
    return NextResponse.json({ ok: false, message: "Invalid membership tier" }, { status: 400 });
  }

  const tier = RAAHI_MEMBERSHIP_TIERS[tierId];
  const profile = await getCustomerWithPreferencesById(auth.customerId);
  const orderId = `SMV_${tierId.toUpperCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const nowIso = new Date().toISOString();
  const validUntilIso = tier.validityDays
    ? new Date(Date.now() + tier.validityDays * 86_400_000).toISOString()
    : null;

  const cashfree = getCashfreeConfig();

  // If Cashfree API keys are configured, create a live/sandbox Cashfree order
  if (cashfree.configured) {
    const origin = new URL(request.url).origin;
    const cfRes = await fetch(`${cashfree.baseUrl}/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-version": "2023-08-01",
        "x-client-id": cashfree.appId,
        "x-client-secret": cashfree.secretKey,
      },
      body: JSON.stringify({
        order_id: orderId,
        order_amount: tier.priceInr,
        order_currency: "INR",
        customer_details: {
          customer_id: auth.customerId,
          customer_name: profile?.account.fullName || auth.fullName || "SMV Member",
          customer_email: profile?.account.email || auth.email,
          customer_phone:
            profile?.account.mobileE164?.replace(/\D/g, "").slice(-10) || "9999999999",
        },
        order_meta: {
          return_url: `${origin}/my-journeys?tab=membership&order_id={order_id}`,
          notify_url: `${origin}/api/webhooks/cashfree`,
        },
        order_note: tier.name,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const cfData = (await cfRes.json()) as {
      payment_session_id?: string;
      order_id?: string;
      message?: string;
    };

    if (!cfRes.ok || !cfData.payment_session_id) {
      return NextResponse.json(
        { ok: false, message: cfData.message || "Cashfree order creation failed" },
        { status: 502 }
      );
    }

    await fetch(`${config.projectUrl}/rest/v1/customer_subscriptions`, {
      method: "POST",
      headers: headers(config.secretKey),
      body: JSON.stringify({
        customer_id: auth.customerId,
        tier: tier.id,
        status: "pending_payment",
        amount_inr: tier.priceInr,
        deal_audit_quota_total: tier.dealAuditQuota,
        deal_audit_quota_used: 0,
        valid_from: nowIso,
        valid_until: validUntilIso,
        cashfree_order_id: orderId,
      }),
      signal: AbortSignal.timeout(6000),
    });

    return NextResponse.json({
      ok: true,
      mode: "cashfree",
      cashfreeEnv: cashfree.env,
      orderId,
      paymentSessionId: cfData.payment_session_id,
    });
  }

  // Pre-Prod Sandbox Demo fallback when CASHFREE_APP_ID / CASHFREE_SECRET_KEY are not yet set
  if (cashfree.env === "sandbox" && body.sandboxDemoActivate) {
    const invoiceNo = generateGstInvoiceNumber(orderId);
    const subRes = await fetch(`${config.projectUrl}/rest/v1/customer_subscriptions`, {
      method: "POST",
      headers: headers(config.secretKey, "return=representation"),
      body: JSON.stringify({
        customer_id: auth.customerId,
        tier: tier.id,
        status: "active",
        amount_inr: tier.priceInr,
        deal_audit_quota_total: tier.dealAuditQuota,
        deal_audit_quota_used: 0,
        valid_from: nowIso,
        valid_until: validUntilIso,
        cashfree_order_id: orderId,
        cashfree_payment_id: `DEMO_${Date.now()}`,
        gst_invoice_number: invoiceNo,
      }),
      signal: AbortSignal.timeout(6000),
    });
    const createdSubs = subRes.ok ? await subRes.json() : [];
    const createdSub = createdSubs[0];

    if (createdSub?.id && tier.creditAmountInr > 0) {
      await fetch(`${config.projectUrl}/rest/v1/customer_credit_ledger`, {
        method: "POST",
        headers: headers(config.secretKey),
        body: JSON.stringify({
          customer_id: auth.customerId,
          subscription_id: createdSub.id,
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

    return NextResponse.json({
      ok: true,
      mode: "sandbox_demo",
      orderId,
      invoiceNumber: invoiceNo,
      message: `${tier.name} activated in Pre-Prod Sandbox Demo mode.`,
    });
  }

  return NextResponse.json(
    {
      ok: false,
      code: "cashfree_not_configured",
      message:
        "Cashfree API keys (CASHFREE_APP_ID / CASHFREE_SECRET_KEY) are not configured yet.",
    },
    { status: 503 }
  );
}
