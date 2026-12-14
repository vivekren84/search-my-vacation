import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, logTripEvent } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * CRM-17-08 / CRM-17-13: Live Zoho Books Webhook Receiver
 * Attempts deterministic resolution for Bills (BI), Purchase Orders (PO),
 * Estimates (QT), Sales Orders (SO), Invoices (INV), and Payments.
 * Ambiguous or unlinked payloads are persisted into zoho_unlinked_webhooks.
 */
export async function POST(request: Request) {
  const secret = process.env.ZOHO_WEBHOOK_SECRET;
  if (secret) {
    const incoming = request.headers.get("x-zoho-webhook-secret") || "";
    if (incoming !== secret) {
      return NextResponse.json({ ok: false, message: "Invalid webhook secret" }, { status: 401 });
    }
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const eventType = String(payload.event_type || payload.module || "zoho_event");
  const entityObj =
    (payload.invoice as Record<string, unknown>) ||
    (payload.salesorder as Record<string, unknown>) ||
    (payload.estimate as Record<string, unknown>) ||
    (payload.bill as Record<string, unknown>) ||
    (payload.purchaseorder as Record<string, unknown>) ||
    (payload.payment as Record<string, unknown>) ||
    payload;

  const refNum = String(entityObj.reference_number || "").trim();
  const zohoId = String(
    entityObj.invoice_id ||
      entityObj.salesorder_id ||
      entityObj.estimate_id ||
      entityObj.bill_id ||
      entityObj.purchaseorder_id ||
      entityObj.payment_id ||
      ""
  );
  const zohoNumber = String(
    entityObj.invoice_number ||
      entityObj.salesorder_number ||
      entityObj.estimate_number ||
      entityObj.bill_number ||
      entityObj.purchaseorder_number ||
      entityObj.payment_number ||
      ""
  );

  const headers = getAdminHeaders(config.secretKey);
  let matchedTripId: string | null = null;

  if (refNum) {
    const tripRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?deal_reference_id=eq.${encodeURIComponent(refNum)}&select=id&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    );
    const trips = tripRes.ok ? ((await tripRes.json()) as Array<{ id: string }>) : [];
    matchedTripId = trips[0]?.id ?? null;
  }

  if (!matchedTripId && zohoId) {
    const tripRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?or=(zoho_invoice_id.eq.${encodeURIComponent(
        zohoId
      )},zoho_salesorder_id.eq.${encodeURIComponent(zohoId)},zoho_estimate_id.eq.${encodeURIComponent(
        zohoId
      )})&select=id&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    );
    const trips = tripRes.ok ? ((await tripRes.json()) as Array<{ id: string }>) : [];
    matchedTripId = trips[0]?.id ?? null;
  }

  if (matchedTripId) {
    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: matchedTripId,
      eventType: "zoho_webhook_synced",
      actorName: "Zoho Books Webhook",
      comment: `Received ${eventType} (${zohoNumber || zohoId}) from Zoho Books.`,
      newState: { event_type: eventType, zoho_id: zohoId, zoho_number: zohoNumber },
    });
    return NextResponse.json({ ok: true, linkedTripId: matchedTripId });
  }

  // Unlinked / ambiguous -> route to zoho_unlinked_webhooks for /portal/reconciliation review
  await fetch(`${config.projectUrl}/rest/v1/zoho_unlinked_webhooks`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      event_type: eventType,
      zoho_entity_id: zohoId || null,
      zoho_entity_number: zohoNumber || null,
      payload_json: payload,
      conflict_reason: refNum
        ? `No active CRM trip matched reference "${refNum}"`
        : "Missing reference_number / ambiguous client match",
      status: "pending",
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});

  return NextResponse.json({ ok: true, queuedUnlinked: true });
}
