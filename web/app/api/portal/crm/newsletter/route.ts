import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { DIRECT_FINANCIAL_ROLES, getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { isExcludedInternalNewsletterEmail } from "@/lib/portal/newsletter-exclusions";

export const runtime = "nodejs";

export interface NewsletterSubscriberItem {
  email: string;
  fullName: string;
  mobileE164: string | null;
  customerCode: string | null;
  source: "Website Opt-In" | "CRM Master";
  stayCategory: string | null;
  seasonalNotesOptIn: boolean;
  windowAlertsOptIn: boolean;
}

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
    return NextResponse.json({ ok: false, message: "Privilege User or Admin access required" }, { status: 403 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") || "json";

  const [alertsRes, prefsRes, custRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/customer_alert_preferences?dnd_unsubscribed=eq.false&or=(seasonal_notes_opt_in.eq.true,window_alerts_opt_in.eq.true)&select=customer_id,seasonal_notes_opt_in,window_alerts_opt_in,customer_accounts(full_name,email,mobile_e164,crm_customer_code)`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/customer_family_preferences?select=customer_id,preferred_stay_category`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_customers?marketing_opt_out=eq.false&is_archived=eq.false&primary_email=not.is.null&select=customer_code,primary_name,primary_email,primary_mobile`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
  ]);

  const alertRows = alertsRes.ok ? ((await alertsRes.json()) as Array<Record<string, unknown>>) : [];
  const prefRows = prefsRes.ok ? ((await prefsRes.json()) as Array<{ customer_id: string; preferred_stay_category?: string }>) : [];
  const crmRows = custRes.ok ? ((await custRes.json()) as Array<Record<string, unknown>>) : [];

  const stayMap = new Map(prefRows.map((p) => [p.customer_id, p.preferred_stay_category || null]));
  const byEmail = new Map<string, NewsletterSubscriberItem>();

  for (const row of alertRows) {
    const acct = row.customer_accounts as {
      full_name?: string;
      email?: string;
      mobile_e164?: string | null;
      crm_customer_code?: string | null;
    } | null;
    const email = acct?.email?.trim().toLowerCase();
    if (!email || isExcludedInternalNewsletterEmail(email)) continue;
    byEmail.set(email, {
      email,
      fullName: acct?.full_name || email.split("@")[0] || "Traveller",
      mobileE164: acct?.mobile_e164 ?? null,
      customerCode: acct?.crm_customer_code ?? null,
      source: "Website Opt-In",
      stayCategory: stayMap.get(String(row.customer_id)) ?? null,
      seasonalNotesOptIn: Boolean(row.seasonal_notes_opt_in),
      windowAlertsOptIn: Boolean(row.window_alerts_opt_in),
    });
  }

  for (const c of crmRows) {
    const email = typeof c.primary_email === "string" ? c.primary_email.trim().toLowerCase() : "";
    if (!email || !email.includes("@") || isExcludedInternalNewsletterEmail(email) || byEmail.has(email)) continue;
    byEmail.set(email, {
      email,
      fullName: typeof c.primary_name === "string" ? c.primary_name : "Traveller",
      mobileE164: typeof c.primary_mobile === "string" ? c.primary_mobile : null,
      customerCode: typeof c.customer_code === "string" ? c.customer_code : null,
      source: "CRM Master",
      stayCategory: null,
      seasonalNotesOptIn: true,
      windowAlertsOptIn: false,
    });
  }

  const subscribers = Array.from(byEmail.values()).sort((a, b) => a.fullName.localeCompare(b.fullName));

  if (format === "csv") {
    const escapeCsv = (val: string | null | undefined) => {
      const s = (val ?? "").replace(/"/g, '""');
      return `"${s}"`;
    };
    const lines = [
      ["Email", "Full Name", "Mobile (E.164)", "Customer Code", "Source", "Preferred Stay Category", "Seasonal Notes", "Window Alerts"].join(","),
      ...subscribers.map((s) =>
        [
          escapeCsv(s.email),
          escapeCsv(s.fullName),
          escapeCsv(s.mobileE164),
          escapeCsv(s.customerCode),
          escapeCsv(s.source),
          escapeCsv(s.stayCategory),
          s.seasonalNotesOptIn ? "Yes" : "No",
          s.windowAlertsOptIn ? "Yes" : "No",
        ].join(",")
      ),
    ];
    return new NextResponse("\uFEFF" + lines.join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smv-newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  return NextResponse.json({ ok: true, subscribers, totalCount: subscribers.length });
}
