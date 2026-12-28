import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { verifyCronSecret } from "@/lib/portal/cron-auth";
import { getAdminHeaders } from "@/lib/portal/trip-helpers";
import { getIstDateIso, isTerminalTripRecord } from "@/shared/placard-rules";
import {
  dispatchStaffPushAlerts,
  flushQuietHoursDigestIfDue,
  pollExpoPushReceipts,
} from "@/lib/portal/push-dispatcher";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const lockOwner = `cron-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  // Acquire Postgres table lease lock (PgBouncer safe)
  const lockRes = await fetch(`${config.projectUrl}/rest/v1/rpc/fn_acquire_cron_lease`, {
    method: "POST",
    headers,
    body: JSON.stringify({ p_job_name: "staff_push_alerts", p_ttl_seconds: 240, p_owner: lockOwner }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => null);

  const acquired = lockRes?.ok ? Boolean(await lockRes.json().catch(() => false)) : false;
  if (!acquired) {
    return NextResponse.json({ ok: true, skipped: true, reason: "lease_held" });
  }

  try {
    const todayIst = getIstDateIso(0);
    const plus2Ist = getIstDateIso(2);

    // 1. Poll pending Expo push receipts (> 15 min old)
    const receiptsChecked = await pollExpoPushReceipts();

    // 2. Flush overnight quiet-hours digest if now in 09:00–21:59 IST
    const digestsSent = await flushQuietHoursDigestIfDue();

    // 3. Load active staff users by role
    const wuRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_users?deactivated_at=is.null&select=user_id,role`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const staffRows = wuRes.ok
      ? ((await wuRes.json()) as Array<{ user_id: string; role: string }>)
      : [];

    const allStaffIds = staffRows.map((s) => s.user_id);
    const privPlusIds = staffRows
      .filter((s) => ["super_admin", "administrator", "privilege_user"].includes(s.role))
      .map((s) => s.user_id);

    // 4. T-2 Placard Emergency Alerts (bypass quiet hours)
    const placardStages = encodeURIComponent('("Booked/Won","In Travel","In Travel / Active")');
    const placardRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&deal_stage=in.${placardStages}&placard_status=eq.pending&start_date=gte.${todayIst}&start_date=lte.${plus2Ist}&select=id,deal_reference_id,deal_stage,trip_status,notes,is_archived&limit=100`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const placardTrips = placardRes.ok
      ? ((await placardRes.json()) as Array<Record<string, unknown>>).filter(
          (r) =>
            !isTerminalTripRecord({
              dealStage: String(r.deal_stage || ""),
              tripStatus: String(r.trip_status || ""),
              notes: String(r.notes || ""),
              isArchived: Boolean(r.is_archived),
            })
        )
      : [];

    let sentCount = 0;
    let queuedCount = 0;

    for (const t of placardTrips) {
      const code = String(t.deal_reference_id || "Trip");
      const r = await dispatchStaffPushAlerts({
        alertType: "t2_placard",
        entityId: String(t.id),
        dispatchBucket: todayIst,
        priority: "emergency",
        safeTitle: "Pre-Departure Placard Pending",
        safeBody: `T-2 Placard pending on ${code} — tap to open`,
        deepLinkData: {
          alertType: "t2_placard",
          dealId: String(t.id),
          dealCode: code,
          route: `/(tabs)/trips/${String(t.id)}`,
        },
        recipientUserIds: allStaffIds,
      });
      sentCount += r.sent;
    }

    // 5. Departure Check Emergency Alerts (In Travel, end_date <= today, guest_departed_at IS NULL)
    const depStages = encodeURIComponent('("In Travel","In Travel / Active")');
    const depRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&deal_stage=in.${depStages}&guest_departed_at=is.null&end_date=not.is.null&end_date=lte.${todayIst}&select=id,deal_reference_id,deal_stage,trip_status,notes,is_archived&limit=100`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const depTrips = depRes.ok
      ? ((await depRes.json()) as Array<Record<string, unknown>>).filter(
          (r) =>
            !isTerminalTripRecord({
              dealStage: String(r.deal_stage || ""),
              tripStatus: String(r.trip_status || ""),
              notes: String(r.notes || ""),
              isArchived: Boolean(r.is_archived),
            })
        )
      : [];

    for (const t of depTrips) {
      const code = String(t.deal_reference_id || "Trip");
      const r = await dispatchStaffPushAlerts({
        alertType: "in_travel_departure",
        entityId: String(t.id),
        dispatchBucket: todayIst,
        priority: "emergency",
        safeTitle: "Active Trip Departure Check",
        safeBody: `Active trip departure check due on ${code} — tap to review`,
        deepLinkData: {
          alertType: "in_travel_departure",
          dealId: String(t.id),
          dealCode: code,
          route: `/(tabs)/trips/${String(t.id)}`,
        },
        recipientUserIds: allStaffIds,
      });
      sentCount += r.sent;
    }

    // 6. 48h Quote Expiry Alerts (Standard, respects quiet hours)
    const expRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&quote_status=eq.Sent&quote_expiry_date=gte.${todayIst}&quote_expiry_date=lte.${plus2Ist}&select=id,deal_reference_id,lead_owner_id&limit=100`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const expTrips = expRes.ok ? ((await expRes.json()) as Array<Record<string, unknown>>) : [];
    for (const t of expTrips) {
      const code = String(t.deal_reference_id || "Trip");
      const ownerId = typeof t.lead_owner_id === "string" ? t.lead_owner_id : null;
      const recipients = ownerId ? Array.from(new Set([ownerId, ...privPlusIds])) : privPlusIds;
      const r = await dispatchStaffPushAlerts({
        alertType: "quote_expiry_48h",
        entityId: String(t.id),
        dispatchBucket: todayIst,
        priority: "standard",
        safeTitle: "Quotation Expiring Within 48h",
        safeBody: `Quotation expires within 48h on ${code} — tap to follow up`,
        deepLinkData: {
          alertType: "quote_expiry_48h",
          dealId: String(t.id),
          dealCode: code,
          route: `/(tabs)/trips/${String(t.id)}`,
        },
        recipientUserIds: recipients,
      });
      sentCount += r.sent;
      queuedCount += r.queued;
    }

    // 7. Overdue / Due-Today Vendor Payouts (Standard, privilege_user+ only)
    const payRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_vendor_payouts?status=in.(pending,overdue)&due_date=lte.${todayIst}&select=id,trip_id,workspace_trips(deal_reference_id)&limit=100`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ).catch(() => null);
    const duePayouts = payRes?.ok ? ((await payRes.json()) as Array<Record<string, unknown>>) : [];
    for (const p of duePayouts) {
      const tripObj = p.workspace_trips as { deal_reference_id?: string } | null;
      const code = tripObj?.deal_reference_id || "Deal";
      const r = await dispatchStaffPushAlerts({
        alertType: "vendor_payout_due",
        entityId: String(p.id),
        dispatchBucket: todayIst,
        priority: "standard",
        safeTitle: "Vendor Payout Tranche Due",
        safeBody: `Vendor payout tranche due on ${code} — tap to review`,
        deepLinkData: {
          alertType: "vendor_payout_due",
          dealId: typeof p.trip_id === "string" ? p.trip_id : null,
          dealCode: code,
          route: "/(tabs)/tasks",
        },
        recipientUserIds: privPlusIds,
      });
      sentCount += r.sent;
      queuedCount += r.queued;
    }

    return NextResponse.json({
      ok: true,
      receiptsChecked,
      digestsSent,
      sentCount,
      queuedCount,
    });
  } finally {
    await fetch(`${config.projectUrl}/rest/v1/rpc/fn_release_cron_lease`, {
      method: "POST",
      headers,
      body: JSON.stringify({ p_job_name: "staff_push_alerts", p_owner: lockOwner }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  }
}
