import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { checkDeskUserTripOwnership, getAdminHeaders, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { isInternationalTrip, VISA_STATUS_STAGES } from "@/lib/portal/r172-passport-dpdp";

export const runtime = "nodejs";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });

  // Strict MH-01 Risk Mitigation: Never allow Visa Checklist updates on Domestic trips
  const tripRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}&select=id,trip_type,deal_reference_id,lead_owner_id`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  const trips = tripRes.ok ? ((await tripRes.json()) as Array<{ id: string; trip_type?: string; lead_owner_id?: string | null }>) : [];
  const trip = trips[0];
  if (!trip) {
    return NextResponse.json({ ok: false, message: "Trip not found." }, { status: 404 });
  }
  const ownershipBlock = checkDeskUserTripOwnership({
    caller,
    existingLeadOwnerId: trip.lead_owner_id ?? null,
  });
  if (ownershipBlock) return ownershipBlock;
  if (!isInternationalTrip(trip.trip_type)) {
    return NextResponse.json(
      { ok: false, message: "MH-01 Guard: Visa Readiness Tracker applies strictly to International trips." },
      { status: 400 }
    );
  }

  const body = (await request.json().catch(() => ({}))) as {
    visaStatus?: string;
    visaAppointmentDate?: string | null;
    visaReminderEnabled?: boolean;
    visaNotes?: string | null;
  };

  const visaStatus = body.visaStatus || "Not Started";
  if (!VISA_STATUS_STAGES.includes(visaStatus as any)) {
    return NextResponse.json({ ok: false, message: "Invalid visa status." }, { status: 400 });
  }

  const patchRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        visa_status: visaStatus,
        visa_appointment_date: body.visaAppointmentDate ? body.visaAppointmentDate.slice(0, 10) : null,
        visa_reminder_enabled: Boolean(body.visaReminderEnabled),
        visa_notes: body.visaNotes?.trim() || null,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(5000),
    }
  );

  if (!patchRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to update visa readiness." }, { status: 500 });
  }
  const updated = (await patchRes.json()) as Array<Record<string, unknown>>;

  await logTripEvent({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    tripId: id,
    actorId: caller.userId,
    actorName: caller.displayName,
    eventType: "VISA_STATUS_UPDATED",
    newState: {
      visa_status: visaStatus,
      visa_appointment_date: body.visaAppointmentDate || null,
      visa_reminder_enabled: Boolean(body.visaReminderEnabled),
    },
    comment: `Visa readiness updated → ${visaStatus}${body.visaAppointmentDate ? ` (Appt: ${body.visaAppointmentDate.slice(0, 10)})` : ""}`,
  });

  return NextResponse.json({ ok: true, trip: updated[0] });
}
