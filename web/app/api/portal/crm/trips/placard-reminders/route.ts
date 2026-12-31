import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { DIRECT_FINANCIAL_ROLES, getAdminHeaders, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { getIstDateIso, isTerminalTripRecord } from "@/lib/portal/placard-reminders";
import { fetchActiveAdvisorWhatsAppContacts } from "@/lib/portal/advisor-whatsapp";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const todayIst = getIstDateIso(0);
  const plus2Ist = getIstDateIso(2);
  const nowIso = new Date().toISOString();
  const headers = getAdminHeaders(config.secretKey);

  const stageFilter = encodeURIComponent('("Booked/Won","In Travel","In Travel / Active")');
  const [tripsRes, staffRes, advisors] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&deal_stage=in.${stageFilter}&placard_status=eq.pending&start_date=gte.${todayIst}&start_date=lte.${plus2Ist}&or=(placard_snoozed_until.is.null,placard_snoozed_until.lte.${encodeURIComponent(
        nowIso
      )})&select=id,deal_reference_id,destination,start_date,deal_stage,trip_status,notes,is_archived,lead_owner_id,placard_snooze_count,placard_snoozed_by,placard_snoozed_until,workspace_customers(primary_name)&order=start_date.asc`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(`${config.projectUrl}/rest/v1/workspace_users?select=user_id,display_name`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(5000),
    }),
    fetchActiveAdvisorWhatsAppContacts(config),
  ]);

  if (!tripsRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to load placard reminders." }, { status: 500 });
  }

  const rows = ((await tripsRes.json()) as Array<Record<string, unknown>>).filter(
    (r) =>
      !isTerminalTripRecord({
        dealStage: r.deal_stage ? String(r.deal_stage) : null,
        tripStatus: r.trip_status ? String(r.trip_status) : null,
        notes: r.notes ? String(r.notes) : null,
        isArchived: Boolean(r.is_archived),
      })
  );
  const staffRows = staffRes.ok
    ? ((await staffRes.json()) as Array<{ user_id?: string; display_name?: string }>)
    : [];
  const staffMap = new Map(staffRows.map((s) => [String(s.user_id || ""), s.display_name || "Team"]));

  const reminders = rows.map((r) => {
    const cust = r.workspace_customers as { primary_name?: string } | null;
    const ownerId = r.lead_owner_id ? String(r.lead_owner_id) : "";
    return {
      tripId: String(r.id),
      dealReferenceId: String(r.deal_reference_id || ""),
      customerName: cust?.primary_name || "Traveller",
      destination: String(r.destination || "—"),
      startDate: String(r.start_date || ""),
      dealStage: String(r.deal_stage || ""),
      leadOwnerName: ownerId ? staffMap.get(ownerId) || "Assigned Advisor" : "Unassigned",
      snoozeCount: Number(r.placard_snooze_count ?? 0),
      lastSnoozedBy: r.placard_snoozed_by ? String(r.placard_snoozed_by) : null,
    };
  });

  return NextResponse.json({ ok: true, reminders, advisors });
}

export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
    return NextResponse.json(
      { ok: false, message: "Forbidden: Desk Advisors have read-only access to placard reminders." },
      { status: 403 }
    );
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    tripId?: string;
    action?: "sent" | "snooze" | "na" | "reset";
  };
  if (!body.tripId || !body.action) {
    return NextResponse.json({ ok: false, message: "tripId and action are required." }, { status: 400 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const tripRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(
      body.tripId
    )}&select=id,deal_reference_id,readiness_checklist,placard_snooze_count`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  if (!tripRes.ok) {
    return NextResponse.json({ ok: false, message: "Trip not found." }, { status: 404 });
  }
  const tripRows = (await tripRes.json()) as Array<Record<string, unknown>>;
  if (tripRows.length === 0) {
    return NextResponse.json({ ok: false, message: "Trip not found." }, { status: 404 });
  }
  const trip = tripRows[0];
  const actorName = caller.displayName || caller.email;
  const now = new Date();
  const nowIso = now.toISOString();
  const existingChecklist = (trip.readiness_checklist as Record<string, boolean>) || {};

  let patch: Record<string, unknown> = { updated_at: nowIso };
  let eventType = "placard_updated";
  let comment = "";

  if (body.action === "sent") {
    patch = {
      ...patch,
      placard_status: "sent",
      placard_sent_at: nowIso,
      placard_sent_by: actorName,
      placard_snoozed_until: null,
      readiness_checklist: { ...existingChecklist, placard_sent: true },
    };
    eventType = "placard_sent";
    comment = `${actorName} marked Placard Sent.`;
  } else if (body.action === "na") {
    patch = {
      ...patch,
      placard_status: "na",
      placard_sent_at: nowIso,
      placard_sent_by: actorName,
      placard_snoozed_until: null,
      readiness_checklist: { ...existingChecklist, placard_sent: true },
    };
    eventType = "placard_marked_na";
    comment = `${actorName} marked Placard Not Required (N/A).`;
  } else if (body.action === "snooze") {
    const snoozedUntilIso = new Date(now.getTime() + 3 * 3600_000).toISOString();
    const nextCount = Number(trip.placard_snooze_count ?? 0) + 1;
    patch = {
      ...patch,
      placard_status: "pending",
      placard_snoozed_until: snoozedUntilIso,
      placard_snooze_count: nextCount,
      placard_snoozed_by: actorName,
    };
    eventType = "placard_snoozed";
    const istTime = new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(snoozedUntilIso));
    comment = `${actorName} snoozed placard reminder for 3 hrs (until ${istTime} IST; snooze #${nextCount}).`;
  } else if (body.action === "reset") {
    patch = {
      ...patch,
      placard_status: "pending",
      placard_sent_at: null,
      placard_sent_by: null,
      placard_snoozed_until: null,
      readiness_checklist: { ...existingChecklist, placard_sent: false },
    };
    eventType = "placard_reverted";
    comment = `${actorName} reverted Placard Sent back to Pending.`;
  } else {
    return NextResponse.json({ ok: false, message: "Invalid action." }, { status: 400 });
  }

  const patchRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(body.tripId)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify(patch),
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!patchRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to update placard status." }, { status: 500 });
  }

  await logTripEvent({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    tripId: body.tripId,
    actorId: caller.userId,
    actorName,
    eventType,
    comment,
  });

  return NextResponse.json({ ok: true, message: comment, patch });
}
