import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { RAAHI_MEMBERSHIP_TIERS } from "@/config/raahi-membership.config";
import {
  generateGstInvoiceNumber,
  getCashfreeConfig,
  verifyCashfreeWebhookSignature,
  type SubscriptionRecord,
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
  const rawBody = await request.text();
  const timestamp = request.headers.get("x-webhook-timestamp") || "";
  const signature = request.headers.get("x-webhook-signature") || "";

  const cashfree = getCashfreeConfig();
  if (!cashfree.configured) {
    return NextResponse.json({ ok: false, message: "Cashfree not configured" }, { status: 503 });
  }

  const validSig = verifyCashfreeWebhookSignature({
    rawBody,
    timestamp,
    signature,
    secretKey: cashfree.secretKey,
  });
  if (!validSig) {
    return NextResponse.json({ ok: false, message: "Invalid signature" }, { status: 401 });
  }

  const event = JSON.parse(rawBody) as {
    type?: string;
    data?: {
      order?: { order_id?: string };
      payment?: { cf_payment_id?: string | number; payment_status?: string };
    };
  };

  const orderId = event.data?.order?.order_id;
  const paymentStatus = event.data?.payment?.payment_status;
  const paymentId = String(event.data?.payment?.cf_payment_id || "");

  if (!orderId || paymentStatus !== "SUCCESS") {
    return NextResponse.json({ ok: true, ignored: true });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database unavailable" }, { status: 500 });
  }

  const subRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_subscriptions?cashfree_order_id=eq.${encodeURIComponent(orderId)}&limit=1`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const subs: SubscriptionRecord[] = subRes.ok ? await subRes.json() : [];
  const sub = subs[0];
  if (!sub) {
    return NextResponse.json({ ok: false, message: "Order not found" }, { status: 404 });
  }

  // Idempotent guard
  if (sub.status === "active") {
    return NextResponse.json({ ok: true, alreadyActive: true });
  }

  const tier = RAAHI_MEMBERSHIP_TIERS[sub.tier];
  const invoiceNo = generateGstInvoiceNumber(orderId);
  const nowIso = new Date().toISOString();

  await fetch(
    `${config.projectUrl}/rest/v1/customer_subscriptions?id=eq.${sub.id}`,
    {
      method: "PATCH",
      headers: headers(config.secretKey),
      body: JSON.stringify({
        status: "active",
        cashfree_payment_id: paymentId,
        gst_invoice_number: invoiceNo,
        valid_from: nowIso,
        valid_until: tier.validityDays
          ? new Date(Date.now() + tier.validityDays * 86_400_000).toISOString()
          : null,
        updated_at: nowIso,
      }),
      signal: AbortSignal.timeout(6000),
    }
  );

  if (tier.creditAmountInr > 0) {
    await fetch(`${config.projectUrl}/rest/v1/customer_credit_ledger`, {
      method: "POST",
      headers: headers(config.secretKey),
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

  return NextResponse.json({ ok: true, activated: true, invoiceNumber: invoiceNo });
}
