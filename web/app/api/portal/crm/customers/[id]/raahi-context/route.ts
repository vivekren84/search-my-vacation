import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { DIRECT_FINANCIAL_ROLES, getAdminHeaders, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const headers = getAdminHeaders(config.secretKey);

  const custRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(id)}&select=id,customer_code,auth_user_id,raahi_tier,raahi_credit_balance,marketing_opt_out&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  if (!custRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to load customer" }, { status: 500 });
  }
  const custRows = (await custRes.json()) as Array<{
    id: string;
    customer_code: string;
    auth_user_id?: string | null;
    raahi_tier?: string | null;
    raahi_credit_balance?: number | null;
    marketing_opt_out?: boolean;
  }>;
  const customer = custRows[0];
  if (!customer) {
    return NextResponse.json({ ok: false, message: "Customer not found" }, { status: 404 });
  }

  const companionsRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_client_companions?client_id=eq.${encodeURIComponent(id)}&is_active=eq.true&select=id,full_name,relationship,dietary_override,mobility_notes`,
    { method: "GET", headers, signal: AbortSignal.timeout(4000) }
  );
  const companionOverrides = companionsRes.ok ? await companionsRes.json() : [];

  let preferences: Record<string, unknown> | null = null;
  let savedPlans: unknown[] = [];
  let annualPlans: unknown[] = [];
  let subscription: Record<string, unknown> | null = null;
  let creditBalance = Number(customer.raahi_credit_balance ?? 0);
  let raahiTier = customer.raahi_tier || "Raahi Explorer";
  let dealAuditsRemaining = 0;

  if (customer.auth_user_id) {
    const authId = encodeURIComponent(customer.auth_user_id);
    const [prefsR, savedR, annualR, subR, ledgerR] = await Promise.all([
      fetch(`${config.projectUrl}/rest/v1/customer_family_preferences?customer_id=eq.${authId}&limit=1`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(4000),
      }),
      fetch(`${config.projectUrl}/rest/v1/raahi_saved_plans?customer_id=eq.${authId}&order=created_at.desc&limit=10`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(4000),
      }),
      fetch(`${config.projectUrl}/rest/v1/raahi_annual_plans?customer_id=eq.${authId}&order=plan_year.desc&limit=5`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(4000),
      }),
      fetch(`${config.projectUrl}/rest/v1/customer_subscriptions?customer_id=eq.${authId}&order=created_at.desc&limit=1`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(4000),
      }),
      fetch(`${config.projectUrl}/rest/v1/customer_credit_ledger?customer_id=eq.${authId}&select=delta_inr`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(4000),
      }),
    ]);

    if (prefsR.ok) {
      const p = (await prefsR.json()) as Array<Record<string, unknown>>;
      preferences = p[0] ?? null;
    }
    if (savedR.ok) savedPlans = await savedR.json();
    if (annualR.ok) annualPlans = await annualR.json();
    if (subR.ok) {
      const s = (await subR.json()) as Array<Record<string, unknown>>;
      subscription = s[0] ?? null;
      if (subscription?.plan_code === "raahi_travel_club") raahiTier = "Raahi Travel Club";
      else if (subscription?.plan_code === "raahi_trip_pass") raahiTier = "Raahi Trip Pass";
      const quota = Number(subscription?.deal_audit_quota ?? 0);
      const used = Number(subscription?.deal_audit_quota_used ?? 0);
      dealAuditsRemaining = Math.max(0, quota - used);
    }
    if (ledgerR.ok) {
      const entries = (await ledgerR.json()) as Array<{ delta_inr?: number }>;
      if (entries.length > 0) {
        creditBalance = entries.reduce((sum, e) => sum + Number(e.delta_inr ?? 0), 0);
      }
    }
  }

  return NextResponse.json({
    ok: true,
    raahiTier,
    creditBalance,
    dealAuditsRemaining,
    marketingOptOut: Boolean(customer.marketing_opt_out),
    preferences,
    companionOverrides,
    savedPlans,
    annualPlans,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    action?: "redeem_credit";
    tripId?: string;
    amountInr?: number;
  };

  if (body.action !== "redeem_credit" || !body.tripId || !body.amountInr || body.amountInr <= 0) {
    return NextResponse.json({ ok: false, message: "Valid tripId and positive amountInr required" }, { status: 400 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const [tripRes, custRes, cfgRes] = await Promise.all([
    fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(body.tripId)}&limit=1`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(4000),
    }),
    fetch(`${config.projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(id)}&limit=1`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(4000),
    }),
    fetch(`${config.projectUrl}/rest/v1/membership_plan_configs?select=*`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(4000),
    }),
  ]);

  const trips = tripRes.ok ? ((await tripRes.json()) as Array<Record<string, unknown>>) : [];
  const custs = custRes.ok ? ((await custRes.json()) as Array<Record<string, unknown>>) : [];
  const cfgs = cfgRes.ok ? ((await cfgRes.json()) as Array<Record<string, unknown>>) : [];
  const trip = trips[0];
  const cust = custs[0];
  if (!trip || !cust) {
    return NextResponse.json({ ok: false, message: "Trip or customer not found" }, { status: 404 });
  }

  const quotePrice = Number(trip.quote_price ?? 0);
  const tierCode =
    cust.raahi_tier === "Raahi Travel Club"
      ? "raahi_travel_club"
      : cust.raahi_tier === "Raahi Trip Pass"
        ? "raahi_trip_pass"
        : "raahi_explorer";
  const matchedCfg = cfgs.find((c) => c.plan_code === tierCode);
  const minBooking = Number(matchedCfg?.min_booking_amount_inr ?? 0);
  if (quotePrice < minBooking) {
    return NextResponse.json(
      { ok: false, message: `Minimum booking amount ₹${minBooking.toLocaleString("en-IN")} required for credit redemption.` },
      { status: 400 }
    );
  }

  const requiresApproval = !DIRECT_FINANCIAL_ROLES.has(caller.role);
  if (requiresApproval) {
    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: body.tripId,
      eventType: "CREDIT_REDEMPTION_REQUESTED",
      actorId: caller.userId,
      actorName: caller.displayName || caller.email,
      comment: `Desk user requested Raahi credit redemption of ₹${body.amountInr} (pending US-153-04 financial approval).`,
      newState: { amount_inr: body.amountInr, customer_id: id },
    });
    return NextResponse.json({
      ok: true,
      pendingApproval: true,
      message: "Credit redemption submitted for financial approval (US-153-04).",
    });
  }

  const newQuotePrice = Math.max(0, quotePrice - body.amountInr);
  await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(body.tripId)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ quote_price: newQuotePrice, updated_at: new Date().toISOString() }),
    signal: AbortSignal.timeout(4000),
  });

  await logTripEvent({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    tripId: body.tripId,
    eventType: "CREDIT_APPLIED",
    actorId: caller.userId,
    actorName: caller.displayName || caller.email,
    comment: `Applied Raahi credit of ₹${body.amountInr} to quote_price (₹${quotePrice} -> ₹${newQuotePrice}).`,
    newState: { amount_inr: body.amountInr, previous_quote: quotePrice, new_quote: newQuotePrice },
  });

  return NextResponse.json({
    ok: true,
    pendingApproval: false,
    newQuotePrice,
    message: `Applied ₹${body.amountInr.toLocaleString("en-IN")} Raahi credit to quote.`,
  });
}
