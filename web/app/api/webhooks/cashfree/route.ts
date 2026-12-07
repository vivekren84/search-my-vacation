import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  activateSubscriptionByOrderId,
  getCashfreeConfig,
  verifyCashfreeWebhookSignature,
} from "@/lib/raahi/membership-service";

export const runtime = "nodejs";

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

  const activation = await activateSubscriptionByOrderId({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    orderId,
    paymentId,
  });

  if (activation.notFound) {
    return NextResponse.json({ ok: false, message: "Order not found" }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    activated: true,
    alreadyActive: activation.alreadyActive,
    invoiceNumber: activation.invoiceNumber,
  });
}
