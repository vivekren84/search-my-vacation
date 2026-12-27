import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { ADMIN_ONLY_ROLES, requireStaffCaller } from "@/lib/portal/trip-helpers";
import {
  buildRetargetingCandidates,
  type LeadRetargetingSourceRow,
  type RaahiPlanRetargetingSourceRow,
  type TripRetargetingSourceRow,
} from "@/lib/staff-portal/retargeting/service";
import type {
  RetargetingOutreachRecord,
  RetargetingOutreachStatus,
} from "@/lib/staff-portal/retargeting/types";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

export async function GET(request: Request) {
  const auth = await requireStaffCaller(request, ADMIN_ONLY_ROLES);
  if (!auth.ok) return auth.response;

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: true, candidates: [] });
  }

  const { searchParams } = new URL(request.url);
  const includeDoNotContact = searchParams.get("includeDnd") === "true";

  const [tripsRes, leadsRes, raahiRes, outreachRes, alertsRes, subsRes, annualRes, custOptOutRes] =
    await Promise.all([
      fetch(
        `${config.projectUrl}/rest/v1/workspace_trips?trip_status=eq.Complete&select=id,deal_reference_id,destination,travel_year,travel_month,start_date,end_date,trip_status,travel_party_type,created_at,workspace_customers(primary_name,primary_mobile,primary_email)&order=created_at.desc&limit=1000`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
      ),
      fetch(
        `${config.projectUrl}/rest/v1/journey_leads?select=id,passport_reference,guest_name,mobile_e164,preferred_destinations,status,created_at&order=created_at.desc&limit=1000`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
      ),
      fetch(
        `${config.projectUrl}/rest/v1/raahi_saved_plans?select=id,customer_id,selected_destination_name,travel_month,created_at,customer_accounts(full_name,mobile_e164,email)&order=created_at.desc&limit=1000`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
      ),
      fetch(
        `${config.projectUrl}/rest/v1/crm_retargeting_outreach?select=client_key,status,snoozed_until,last_outreach_channel,last_outreach_by,last_outreach_at,notes`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
      ),
      fetch(
        `${config.projectUrl}/rest/v1/customer_alert_preferences?dnd_unsubscribed=eq.true&select=customer_accounts(mobile_e164,email)`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
      ),
      fetch(
        `${config.projectUrl}/rest/v1/customer_subscriptions?status=eq.active&select=customer_id`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
      ),
      fetch(
        `${config.projectUrl}/rest/v1/raahi_annual_plans?select=id,customer_id,plan_year,breaks,created_at,customer_accounts(full_name,mobile_e164,email)&order=plan_year.desc&limit=500`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
      ),
      fetch(
        `${config.projectUrl}/rest/v1/workspace_customers?marketing_opt_out=eq.true&select=primary_mobile,primary_email`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
      ),
    ]);

  const trips: TripRetargetingSourceRow[] = tripsRes.ok ? await tripsRes.json() : [];
  const leads: LeadRetargetingSourceRow[] = leadsRes.ok ? await leadsRes.json() : [];
  const raahiPlans: RaahiPlanRetargetingSourceRow[] = raahiRes.ok ? await raahiRes.json() : [];
  const outreachRows: RetargetingOutreachRecord[] = outreachRes.ok ? await outreachRes.json() : [];
  const alertRows: Array<{
    customer_accounts?: { mobile_e164?: string | null; email?: string | null } | null;
  }> = alertsRes.ok ? await alertsRes.json() : [];
  const subRows: Array<{ customer_id: string }> = subsRes.ok ? await subsRes.json() : [];
  const annualRows: Array<{
    id: string;
    customer_id: string;
    plan_year: number;
    breaks?: Array<{ month?: string; label?: string; destination?: string }> | null;
    created_at: string;
    customer_accounts?: { full_name: string; mobile_e164: string | null; email: string | null } | null;
  }> = annualRes.ok ? await annualRes.json() : [];
  const optOutCusts: Array<{ primary_mobile?: string | null; primary_email?: string | null }> = custOptOutRes.ok
    ? await custOptOutRes.json()
    : [];

  // CRM-17-07: Surface Annual Vacation Planner target months 60-90 days ahead
  const month60 = new Date(Date.now() + 60 * 86_400_000).toLocaleString("en-US", { month: "long" }).toLowerCase();
  const month90 = new Date(Date.now() + 90 * 86_400_000).toLocaleString("en-US", { month: "long" }).toLowerCase();
  for (const ap of annualRows) {
    for (const br of ap.breaks || []) {
      const m = (br.month || "").trim();
      if (!m) continue;
      const mLower = m.toLowerCase();
      if (month60.startsWith(mLower.slice(0, 3)) || month90.startsWith(mLower.slice(0, 3))) {
        raahiPlans.push({
          id: `annual-${ap.id}-${m}`,
          customer_id: ap.customer_id,
          selected_destination_name: br.destination || br.label || "Annual Vacation Plan",
          travel_month: m,
          created_at: ap.created_at,
          customer_accounts: ap.customer_accounts ?? null,
        });
      }
    }
  }

  const outreachMap = new Map<string, RetargetingOutreachRecord>();
  for (const row of outreachRows) {
    outreachMap.set(row.client_key, row);
  }

  const dndPhones = new Set<string>();
  const dndEmails = new Set<string>();
  for (const row of alertRows) {
    const mobile = row.customer_accounts?.mobile_e164?.replace(/\D/g, "").slice(-10);
    const email = row.customer_accounts?.email?.trim().toLowerCase();
    if (mobile) dndPhones.add(mobile);
    if (email) dndEmails.add(email);
  }
  for (const oc of optOutCusts) {
    const mobile = oc.primary_mobile?.replace(/\D/g, "").slice(-10);
    const email = oc.primary_email?.trim().toLowerCase();
    if (mobile) dndPhones.add(mobile);
    if (email) dndEmails.add(email);
  }

  const activeSubscriptionCustomerIds = new Set(subRows.map((s) => s.customer_id));

  const candidates = buildRetargetingCandidates({
    trips,
    leads,
    raahiPlans,
    outreachMap,
    dndPhones,
    dndEmails,
    activeSubscriptionCustomerIds,
    includeDoNotContact,
  });

  return NextResponse.json({ ok: true, candidates });
}

export async function PATCH(request: Request) {
  const auth = await requireStaffCaller(request, ADMIN_ONLY_ROLES);
  if (!auth.ok) return auth.response;

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    clientKey?: string;
    customerName?: string;
    mobileE164?: string | null;
    email?: string | null;
    segmentTag?: string;
    retargetingReason?: string;
    status?: RetargetingOutreachStatus;
    lastOutreachChannel?: "whatsapp" | "email" | null;
    lastOutreachBy?: string | null;
    notes?: string;
  };

  if (!body.clientKey || !body.status) {
    return NextResponse.json(
      { ok: false, message: "Missing clientKey or status" },
      { status: 400 }
    );
  }

  const nowIso = new Date().toISOString();
  const snoozedUntil =
    body.status === "snoozed_30d"
      ? new Date(Date.now() + 30 * 86_400_000).toISOString()
      : null;

  const payload = {
    client_key: body.clientKey,
    customer_name: body.customerName || "Client",
    mobile_e164: body.mobileE164 ?? null,
    email: body.email ?? null,
    segment_tag: body.segmentTag || "Repeat Traveller",
    retargeting_reason: body.retargetingReason || "dormancy_9_14m",
    status: body.status,
    snoozed_until: snoozedUntil,
    last_outreach_channel: body.lastOutreachChannel ?? null,
    last_outreach_by: body.lastOutreachBy || "Advisor Desk",
    last_outreach_at: nowIso,
    notes: body.notes ?? "",
    updated_at: nowIso,
  };

  const res = await fetch(
    `${config.projectUrl}/rest/v1/crm_retargeting_outreach?on_conflict=client_key`,
    {
      method: "POST",
      headers: headers(config.secretKey, "resolution=merge-duplicates,return=representation"),
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    return NextResponse.json(
      { ok: false, message: `Failed to update outreach: ${errText}` },
      { status: 500 }
    );
  }

  const rows = await res.json();
  return NextResponse.json({ ok: true, outreach: rows[0] ?? payload });
}
