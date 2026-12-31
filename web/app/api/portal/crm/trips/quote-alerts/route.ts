import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getIstDateIso } from "@/lib/portal/placard-reminders";
import {
  isCurationQuoteTrip,
  isQuote45DayAlertDue,
  isSnoozedForAdvisor,
} from "@/lib/portal/quote-alerts";
import { DIRECT_FINANCIAL_ROLES, getAdminHeaders, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export type QuoteAlertKind = "quote_45d" | "zero_cost" | "prob_unset";

export interface QuoteAlertItem {
  alertKey: string;
  kind: QuoteAlertKind;
  tripId: string;
  dealReferenceId: string;
  customerName: string;
  destination: string;
  targetDateIso: string | null;
  isTentativeMonth: boolean;
  quotePrice: number;
  actualCost: number;
  bookingProbability: number;
  leadOwnerName: string;
}

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const [tripsRes, usersRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&select=id,deal_reference_id,destination,deal_stage,trip_status,is_archived,start_date,travel_month,travel_year,quote_price,actual_cost,booking_probability,quote_45d_alert_done_at,quote_45d_snoozed_by,zero_cost_snoozed_by,prob_unset_alert_ack_by,lead_owner_id,workspace_customers(primary_name)&order=start_date.asc.nullslast&limit=500`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(`${config.projectUrl}/rest/v1/workspace_users?select=user_id,display_name`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(4000),
    }),
  ]);

  if (!tripsRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to load quote alerts" }, { status: 502 });
  }

  const trips = (await tripsRes.json()) as Array<Record<string, unknown>>;
  const users = usersRes.ok ? ((await usersRes.json()) as Array<{ user_id: string; display_name: string }>) : [];
  const ownerMap = new Map(users.map((u) => [u.user_id, u.display_name]));

  const todayIst = getIstDateIso();
  const nowMs = Date.now();
  const emailKey = caller.email.toLowerCase();
  const alerts: QuoteAlertItem[] = [];

  for (const t of trips) {
    const tripObj = {
      deal_stage: typeof t.deal_stage === "string" ? t.deal_stage : null,
      trip_status: typeof t.trip_status === "string" ? t.trip_status : null,
      is_archived: Boolean(t.is_archived),
      start_date: typeof t.start_date === "string" ? t.start_date : null,
      travel_month: typeof t.travel_month === "string" ? t.travel_month : null,
      travel_year: typeof t.travel_year === "number" ? t.travel_year : null,
      quote_45d_alert_done_at: typeof t.quote_45d_alert_done_at === "string" ? t.quote_45d_alert_done_at : null,
    };

    if (!isCurationQuoteTrip(tripObj)) continue;

    const tripId = String(t.id);
    const cust = t.workspace_customers as { primary_name?: string } | null;
    const customerName = cust?.primary_name || "Traveller";
    const dealReferenceId = String(t.deal_reference_id || tripId.slice(0, 8));
    const destination = String(t.destination || "—");
    const quotePrice = Number(t.quote_price ?? 0);
    const actualCost = Number(t.actual_cost ?? 0);
    const bookingProbability = Number(t.booking_probability ?? 0);
    const leadOwnerName = (typeof t.lead_owner_id === "string" && ownerMap.get(t.lead_owner_id)) || "Unassigned";

    // 1. 45-Day Quote Alert (per-advisor snooze, shared Done)
    const due45 = isQuote45DayAlertDue(tripObj, todayIst);
    if (due45.due && !isSnoozedForAdvisor(t.quote_45d_snoozed_by, emailKey, nowMs)) {
      alerts.push({
        alertKey: `quote_45d:${tripId}`,
        kind: "quote_45d",
        tripId,
        dealReferenceId,
        customerName,
        destination,
        targetDateIso: due45.targetDateIso,
        isTentativeMonth: due45.isTentativeMonth,
        quotePrice,
        actualCost,
        bookingProbability,
        leadOwnerName,
      });
    }

    // 2. Daily Zero-Cost / Zero-Quote Alert (immediate for all ₹0 cards in Col 2, per-advisor 1-day snooze)
    if ((quotePrice <= 0 || actualCost <= 0) && !isSnoozedForAdvisor(t.zero_cost_snoozed_by, emailKey, nowMs)) {
      alerts.push({
        alertKey: `zero_cost:${tripId}`,
        kind: "zero_cost",
        tripId,
        dealReferenceId,
        customerName,
        destination,
        targetDateIso: due45.targetDateIso,
        isTentativeMonth: due45.isTentativeMonth,
        quotePrice,
        actualCost,
        bookingProbability,
        leadOwnerName,
      });
    }

    // 3. One-Time Unset Probability Alert (for legacy 0% trips in Col 2)
    const ackMap = (t.prob_unset_alert_ack_by as Record<string, unknown> | null) || {};
    if (bookingProbability <= 0 && !ackMap[emailKey]) {
      alerts.push({
        alertKey: `prob_unset:${tripId}`,
        kind: "prob_unset",
        tripId,
        dealReferenceId,
        customerName,
        destination,
        targetDateIso: due45.targetDateIso,
        isTentativeMonth: due45.isTentativeMonth,
        quotePrice,
        actualCost,
        bookingProbability,
        leadOwnerName,
      });
    }
  }

  return NextResponse.json({ ok: true, alerts });
}

export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
    return NextResponse.json(
      { ok: false, message: "Forbidden: Desk Advisors have read-only access to quote alerts." },
      { status: 403 }
    );
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const tripId = String(body.tripId || "");
  const action = String(body.action || "");
  if (!tripId || !action) {
    return NextResponse.json({ ok: false, message: "tripId and action are required." }, { status: 400 });
  }

  const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });
  const existingRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}&select=id,deal_stage,trip_status,booking_probability,quote_45d_snoozed_by,zero_cost_snoozed_by,prob_unset_alert_ack_by`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  const existingRows = existingRes.ok ? ((await existingRes.json()) as Array<Record<string, unknown>>) : [];
  if (existingRows.length === 0) {
    return NextResponse.json({ ok: false, message: "Trip not found." }, { status: 404 });
  }
  const existing = existingRows[0];
  const emailKey = caller.email.toLowerCase();
  const nowIso = new Date().toISOString();
  const snoozeUntilIso = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  if (action === "snooze_45d") {
    const map = { ...((existing.quote_45d_snoozed_by as Record<string, unknown>) || {}), [emailKey]: snoozeUntilIso };
    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ quote_45d_snoozed_by: map, updated_at: nowIso }),
    });
    return NextResponse.json({ ok: true, snoozedUntil: snoozeUntilIso });
  }

  if (action === "done_45d") {
    if (body.confirmedBooking !== true) {
      return NextResponse.json(
        { ok: false, message: "Explicit booking confirmation is required before marking Done." },
        { status: 400 }
      );
    }
    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        deal_stage: "Booked/Won",
        booking_probability: 100,
        quote_45d_alert_done_at: nowIso,
        quote_45d_alert_done_by: caller.email,
        updated_at: nowIso,
      }),
    });
    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId,
      actorId: caller.userId,
      actorName: caller.displayName,
      eventType: "quote_45d_confirmed_booked",
      previousState: { deal_stage: existing.deal_stage, booking_probability: existing.booking_probability },
      newState: { deal_stage: "Booked/Won", booking_probability: 100 },
      comment: "45-day Quote Alert confirmed booked; auto-moved to Confirmed & Booked (100% probability).",
    });
    return NextResponse.json({ ok: true, movedTo: "Booked/Won" });
  }

  if (action === "mark_lost") {
    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        deal_stage: "Lost",
        trip_status: "Lost",
        quote_45d_alert_done_at: nowIso,
        quote_45d_alert_done_by: caller.email,
        updated_at: nowIso,
      }),
    });
    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId,
      actorId: caller.userId,
      actorName: caller.displayName,
      eventType: "quote_45d_marked_lost",
      previousState: { deal_stage: existing.deal_stage },
      newState: { deal_stage: "Lost" },
      comment: "Marked Lost from 45-day Quote Alert.",
    });
    return NextResponse.json({ ok: true, movedTo: "Lost" });
  }

  if (action === "snooze_zero_cost") {
    const map = { ...((existing.zero_cost_snoozed_by as Record<string, unknown>) || {}), [emailKey]: snoozeUntilIso };
    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ zero_cost_snoozed_by: map, updated_at: nowIso }),
    });
    return NextResponse.json({ ok: true, snoozedUntil: snoozeUntilIso });
  }

  if (action === "ack_prob_unset") {
    const map = { ...((existing.prob_unset_alert_ack_by as Record<string, unknown>) || {}), [emailKey]: nowIso };
    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ prob_unset_alert_ack_by: map, updated_at: nowIso }),
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "set_probability") {
    const probNum = Number(body.bookingProbability);
    if (![20, 40, 60, 80, 100].includes(probNum)) {
      return NextResponse.json({ ok: false, message: "Invalid probability." }, { status: 400 });
    }
    const map = { ...((existing.prob_unset_alert_ack_by as Record<string, unknown>) || {}), [emailKey]: nowIso };
    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        booking_probability: probNum,
        prob_unset_alert_ack_by: map,
        updated_at: nowIso,
      }),
    });
    return NextResponse.json({ ok: true, bookingProbability: probNum });
  }

  return NextResponse.json({ ok: false, message: "Unsupported action." }, { status: 400 });
}
