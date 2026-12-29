import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders } from "@/lib/portal/trip-helpers";
import {
  getIstDateIso,
  isTerminalTripRecord,
  resolvePlacardReminderRecipients,
  sendPlacardBackupEmailForTrip,
} from "@/lib/portal/placard-reminders";

import { verifyCronSecret } from "@/lib/portal/cron-auth";
import { dispatchStaffPushAlerts } from "@/lib/portal/push-dispatcher";

export const runtime = "nodejs";

async function runPlacardReminderCron(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const todayIst = getIstDateIso(0);
  const plus2Ist = getIstDateIso(2);
  const headers = getAdminHeaders(config.secretKey);

  const stageFilter = encodeURIComponent('("Booked/Won","In Travel","In Travel / Active")');
  const [tripsRes, staffRes, recipients] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&deal_stage=in.${stageFilter}&placard_status=eq.pending&placard_t2_email_sent_at=is.null&start_date=gte.${todayIst}&start_date=lte.${plus2Ist}&select=id,deal_reference_id,destination,start_date,deal_stage,trip_status,notes,is_archived,lead_owner_id,placard_t2_email_sent_at,workspace_customers(primary_name)`,
      { method: "GET", headers, signal: AbortSignal.timeout(7000) }
    ),
    fetch(`${config.projectUrl}/rest/v1/workspace_users?select=user_id,display_name`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(5000),
    }),
    resolvePlacardReminderRecipients(config),
  ]);

  if (!tripsRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to query T-2 placard trips" }, { status: 500 });
  }

  const trips = ((await tripsRes.json()) as Array<Record<string, unknown>>).filter(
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

  let sentCount = 0;
  for (const t of trips) {
    const cust = t.workspace_customers as { primary_name?: string } | null;
    const ownerId = t.lead_owner_id ? String(t.lead_owner_id) : "";
    const ok = await sendPlacardBackupEmailForTrip({
      config,
      recipients,
      trip: {
        id: String(t.id),
        dealReferenceId: String(t.deal_reference_id || ""),
        customerName: cust?.primary_name || "Traveller",
        destination: String(t.destination || "—"),
        startDate: String(t.start_date || ""),
        leadOwnerName: ownerId ? staffMap.get(ownerId) || null : null,
        placardT2EmailSentAt: t.placard_t2_email_sent_at ? String(t.placard_t2_email_sent_at) : null,
      },
    });
    if (ok) sentCount += 1;
    try {
      const dealCode = String(t.deal_reference_id || t.id);
      const allUserIds = staffRows
        .map((s) => (s.user_id ? String(s.user_id) : ""))
        .filter(Boolean);
      const targetIds = ownerId ? Array.from(new Set([ownerId, ...allUserIds])) : allUserIds;
      if (targetIds.length > 0) {
        await dispatchStaffPushAlerts({
          alertType: "t2_placard",
          entityId: String(t.id),
          dispatchBucket: todayIst,
          recipientUserIds: targetIds,
          priority: "emergency",
          safeTitle: "T-2 Placard pending",
          safeBody: `T-2 Placard pending on ${dealCode} — tap to open`,
          deepLinkData: {
            alertType: "t2_placard",
            dealId: String(t.id),
            dealCode,
            route: `/(tabs)/trips/${String(t.id)}`,
          },
        });
      }
    } catch (pushErr) {
      console.error("[cron/placard-reminders] non-blocking push error:", pushErr);
    }
  }

  return NextResponse.json({
    ok: true,
    checkedCount: trips.length,
    sentCount,
    recipientCount: recipients.length,
  });
}

export async function GET(request: Request) {
  return runPlacardReminderCron(request);
}

export async function POST(request: Request) {
  return runPlacardReminderCron(request);
}
