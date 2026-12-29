import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { ADMIN_ONLY_ROLES, DIRECT_FINANCIAL_ROLES, FINANCIAL_VIEW_ROLES, getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";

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

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "json";
  const channelFilter = searchParams.get("channel") || "all";
  const yearFilter = searchParams.get("year") || "all";

  const isExecutive = ADMIN_ONLY_ROLES.has(caller.role);
  const isPrivilege = DIRECT_FINANCIAL_ROLES.has(caller.role) && !isExecutive;
  const canViewFinancials = FINANCIAL_VIEW_ROLES.has(caller.role);
  const isDesk = !isExecutive && !isPrivilege;

  if (format === "csv" && !isExecutive) {
    return NextResponse.json({ ok: false, message: "Executive export restricted to Admin / Super Admin." }, { status: 403 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const [tripsRes, payoutsRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?select=id,deal_reference_id,deal_channel,customer_id,lead_owner_id,destination,travel_year,deal_stage,quote_price,actual_cost,gst_amount,profit,amount_received,balance_due,start_date&limit=2000`,
      { method: "GET", headers, signal: AbortSignal.timeout(8000) }
    ),
    canViewFinancials
      ? fetch(
          `${config.projectUrl}/rest/v1/workspace_vendor_payouts?payout_status=neq.Paid&select=amount_inr,due_date,payout_status`,
          { method: "GET", headers, signal: AbortSignal.timeout(5000) }
        )
      : Promise.resolve(null),
  ]);

  let trips = tripsRes.ok ? ((await tripsRes.json()) as Array<Record<string, unknown>>) : [];
  if (channelFilter !== "all") {
    trips = trips.filter((t) => String(t.deal_channel || "") === channelFilter);
  }
  if (yearFilter !== "all") {
    trips = trips.filter((t) => String(t.travel_year || "") === yearFilter);
  }

  const wonTrips = trips.filter((t) =>
    ["Booked/Won", "In Travel", "Complete"].includes(String(t.deal_stage || ""))
  );
  const totalReceivable = wonTrips.reduce((s, t) => s + Math.max(0, Number(t.balance_due ?? 0)), 0);
  const payouts = payoutsRes && payoutsRes.ok ? ((await payoutsRes.json()) as Array<{ amount_inr?: number; due_date?: string }>) : [];
  const todayIso = new Date().toISOString().slice(0, 10);
  const totalVendorPayable = payouts.reduce((s, p) => s + Number(p.amount_inr ?? 0), 0);
  const overdueVendorPayable = payouts
    .filter((p) => (p.due_date || "") < todayIso)
    .reduce((s, p) => s + Number(p.amount_inr ?? 0), 0);
  const totalQuotePrice = wonTrips.reduce((s, t) => s + Number(t.quote_price ?? 0), 0);
  const totalActualCost = wonTrips.reduce((s, t) => s + Number(t.actual_cost ?? 0), 0);
  const totalNetProfit = wonTrips.reduce((s, t) => s + Number(t.profit ?? 0), 0);
  const totalGstAmount = wonTrips.reduce((s, t) => s + Number(t.gst_amount ?? 0), 0);
  const avgMarginPercent =
    totalQuotePrice > 0 ? Math.round((totalNetProfit / totalQuotePrice) * 1000) / 10 : 0;

  // desk_user: Personal pipeline snapshot + read-only margins & schedules (Rule B)
  if (isDesk) {
    const myTrips = caller.userId
      ? trips.filter((t) => String(t.lead_owner_id || "") === caller.userId)
      : [];
    return NextResponse.json({
      ok: true,
      tier: "desk_user",
      personalPipeline: {
        totalAssigned: myTrips.length,
        enquiries: myTrips.filter((t) => t.deal_stage === "Enquiry" || t.deal_stage === "In Progress").length,
        quotesSent: myTrips.filter((t) => t.deal_stage === "Proposal Sent").length,
        bookedWon: myTrips.filter((t) => t.deal_stage === "Booked/Won" || t.deal_stage === "In Travel").length,
        upcomingDepartures: myTrips.filter(
          (t) => typeof t.start_date === "string" && t.start_date >= todayIso && t.deal_stage === "Booked/Won"
        ).length,
      },
      margins: {
        totalQuotePrice,
        totalActualCost,
        totalNetProfit,
        avgMarginPercent,
        totalGstAmount,
      },
      schedules: {
        totalReceivable,
        totalVendorPayable,
        overdueVendorPayable,
      },
    });
  }

  const stageCounts: Record<string, number> = {};
  for (const t of trips) {
    const st = String(t.deal_stage || "Enquiry");
    stageCounts[st] = (stageCounts[st] || 0) + 1;
  }

  if (isPrivilege) {
    return NextResponse.json({
      ok: true,
      tier: "privilege_user",
      funnel: {
        totalDeals: trips.length,
        stageCounts,
        conversionRatePercent: trips.length > 0 ? Math.round((wonTrips.length / trips.length) * 1000) / 10 : 0,
      },
      schedules: {
        totalReceivable,
        totalVendorPayable,
        overdueVendorPayable,
      },
    });
  }

  // super_admin & administrator: Full Executive Margin, 5% GST, Cashflow & Repeat Share
  const totalCollected = wonTrips.reduce((s, t) => s + Number(t.amount_received ?? 0), 0);

  const custCounts = new Map<string, number>();
  for (const t of wonTrips) {
    const cid = String(t.customer_id || "");
    if (cid) custCounts.set(cid, (custCounts.get(cid) || 0) + 1);
  }
  const repeatRevenue = wonTrips
    .filter((t) => (custCounts.get(String(t.customer_id || "")) || 0) > 1)
    .reduce((s, t) => s + Number(t.quote_price ?? 0), 0);
  const repeatTravellerSharePercent =
    totalQuotePrice > 0 ? Math.round((repeatRevenue / totalQuotePrice) * 1000) / 10 : 0;

  if (format === "csv") {
    const lines = [
      ["Deal Reference", "Channel", "Destination", "Stage", "Quote Price (INR)", "Actual Cost (INR)", "5% Margin GST (INR)", "Net Profit (INR)", "Collected (INR)", "Balance Due (INR)"].join(","),
      ...wonTrips.map((t) =>
        [
          `"${String(t.deal_reference_id || "")}"`,
          `"${String(t.deal_channel || "")}"`,
          `"${String(t.destination || "").replace(/"/g, '""')}"`,
          `"${String(t.deal_stage || "")}"`,
          Number(t.quote_price ?? 0),
          Number(t.actual_cost ?? 0),
          Number(t.gst_amount ?? 0),
          Number(t.profit ?? 0),
          Number(t.amount_received ?? 0),
          Number(t.balance_due ?? 0),
        ].join(",")
      ),
    ];
    return new NextResponse("\uFEFF" + lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smv-executive-analytics-${todayIso}.csv"`,
      },
    });
  }

  return NextResponse.json({
    ok: true,
    tier: "executive",
    funnel: {
      totalDeals: trips.length,
      stageCounts,
      conversionRatePercent: trips.length > 0 ? Math.round((wonTrips.length / trips.length) * 1000) / 10 : 0,
    },
    margins: {
      totalQuotePrice,
      totalActualCost,
      totalNetProfit,
      avgMarginPercent,
      totalGstAmount,
      repeatTravellerSharePercent,
    },
    cashflow: {
      totalCollected,
      totalReceivable,
      totalVendorPayable,
      overdueVendorPayable,
    },
  });
}
