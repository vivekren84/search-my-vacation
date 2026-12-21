import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { calculateCancellationMath } from "@/lib/portal/r172-financial-controls";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }
  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trip_cancellations?trip_id=eq.${encodeURIComponent(id)}&order=created_at.desc`,
    { headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  const cancellations = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, cancellations });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!["super_admin", "administrator", "privilege_user"].includes(caller.role)) {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    departureDate?: string | null;
    cancellationDate?: string | null;
    grossBookingValue?: number;
    vendorRecoverable?: number;
    vendorPenalty?: number;
    smvCancellationFee?: number;
    gstRatePct?: number;
    notes?: string;
    markTripCancelled?: boolean;
  };

  const math = calculateCancellationMath({
    grossBookingValue: Number(body.grossBookingValue || 0),
    departureDate: body.departureDate || null,
    cancellationDate: body.cancellationDate || new Date().toISOString().slice(0, 10),
    vendorRecoverable: Number(body.vendorRecoverable || 0),
    vendorPenalty: Number(body.vendorPenalty || 0),
    smvCancellationFee: Number(body.smvCancellationFee || 0),
    gstRatePct: Number(body.gstRatePct ?? 18),
  });

  const headers = {
    ...getAdminHeaders(config.secretKey),
    Prefer: "return=representation",
  };

  const insRes = await fetch(`${config.projectUrl}/rest/v1/workspace_trip_cancellations`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      trip_id: id,
      departure_date: body.departureDate ? body.departureDate.slice(0, 10) : null,
      cancellation_date: (body.cancellationDate || new Date().toISOString()).slice(0, 10),
      days_before_departure: math.daysBeforeDeparture,
      gross_booking_value: math.grossBookingValue,
      vendor_recoverable: math.vendorRecoverable,
      vendor_penalty: math.vendorPenalty,
      smv_cancellation_fee: math.smvCancellationFee,
      gst_amount: math.gstAmount,
      net_refund_amount: math.netRefundAmount,
      slab_label: math.matchedSlab.label,
      notes: body.notes?.trim() || null,
      created_by: caller.userId || null,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!insRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to save cancellation calculation." }, { status: 500 });
  }
  const saved = (await insRes.json()) as Array<Record<string, unknown>>;

  // Update trip cancellation metadata (+ optional stage move to Lost/Cancelled if requested)
  await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      cancelled_at: new Date().toISOString(),
      cancellation_net_refund: math.netRefundAmount,
      ...(body.markTripCancelled ? { deal_stage: "Lost" } : {}),
      updated_at: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(5000),
  });

  // Audit event + Finance Zoho Credit Note task trigger
  await logTripEvent({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    tripId: id,
    actorId: caller.userId,
    actorName: caller.displayName,
    eventType: "trip_cancellation_credit_note_due",
    newState: {
      net_refund_amount: math.netRefundAmount,
      smv_cancellation_fee: math.smvCancellationFee,
      gst_amount: math.gstAmount,
      slab: math.matchedSlab.label,
    },
    comment: `Cancellation calculated (${math.matchedSlab.label}): Net Refund ₹${math.netRefundAmount.toLocaleString("en-IN")} | SMV Fee ₹${math.smvCancellationFee.toLocaleString("en-IN")} + GST ₹${math.gstAmount.toLocaleString("en-IN")}. Finance task: Issue Zoho Credit Note.`,
  });

  return NextResponse.json({ ok: true, cancellation: saved[0], math });
}
