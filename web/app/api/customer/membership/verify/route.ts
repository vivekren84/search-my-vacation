import { NextResponse } from "next/server";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  activateSubscriptionByOrderId,
  getCashfreeConfig,
} from "@/lib/raahi/membership-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const auth = await getAuthenticatedCustomerFromCookies();
  if (!auth) {
    return NextResponse.json({ ok: false, message: "Authentication required" }, { status: 401 });
  }

  const body = (await request.json()) as { orderId?: string };
  const orderId = body.orderId?.trim();
  if (!orderId) {
    return NextResponse.json({ ok: false, message: "Missing orderId" }, { status: 400 });
  }

  const cashfree = getCashfreeConfig();
  const config = getSupabaseAdminConfig();
  if (!cashfree.configured || !config) {
    return NextResponse.json(
      { ok: false, message: "Cashfree or database not configured" },
      { status: 503 }
    );
  }

  const cfRes = await fetch(
    `${cashfree.baseUrl}/orders/${encodeURIComponent(orderId)}`,
    {
      method: "GET",
      headers: {
        "x-api-version": "2023-08-01",
        "x-client-id": cashfree.appId,
        "x-client-secret": cashfree.secretKey,
      },
      signal: AbortSignal.timeout(8000),
    }
  );

  const cfData = (await cfRes.json()) as {
    order_status?: string;
    cf_order_id?: string | number;
    message?: string;
  };

  if (!cfRes.ok) {
    return NextResponse.json(
      { ok: false, message: cfData.message || "Could not verify Cashfree order" },
      { status: 502 }
    );
  }

  if (cfData.order_status !== "PAID") {
    return NextResponse.json({
      ok: false,
      orderStatus: cfData.order_status || "PENDING",
      message: `Payment status is ${cfData.order_status || "PENDING"}.`,
    });
  }

  const activation = await activateSubscriptionByOrderId({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    orderId,
    paymentId: String(cfData.cf_order_id || orderId),
    expectedCustomerId: auth.customerId,
  });

  if (activation.forbidden) {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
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
