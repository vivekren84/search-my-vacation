import { NextResponse } from "next/server";
import { isRaahiCrmEnabled } from "@/config/raahi.config";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { sanitizeScorecardForCustomer } from "@/lib/raahi/milestone4-service";
import { requireStaffCaller } from "@/lib/portal/trip-helpers";
import type { DealAuditScorecard } from "@/lib/raahi/milestone4-types";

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
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  if (!isRaahiCrmEnabled()) {
    return NextResponse.json({ ok: true, audits: [], disabled: true });
  }
  const config = getSupabaseAdminConfig();
  if (!config) return NextResponse.json({ ok: true, audits: [] });

  const [res, prefsRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/deal_audit_requests?select=*,customer_accounts(full_name,email,mobile_e164)&order=created_at.desc&limit=50`,
      { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/customer_family_preferences?select=customer_id,preferred_stay_category,adults_count,children_count,seniors_count,comfort_tier,pace_preference`,
      { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
    ),
  ]);

  const rawAudits = res.ok ? ((await res.json()) as Array<Record<string, unknown>>) : [];
  const prefsRows = prefsRes.ok ? ((await prefsRes.json()) as Array<Record<string, unknown>>) : [];
  const prefsMap = new Map(prefsRows.map((p) => [String(p.customer_id), p]));

  const nowMs = Date.now();
  const audits = rawAudits.map((a) => {
    const createdMs = typeof a.created_at === "string" ? Date.parse(a.created_at) : nowMs;
    const elapsedHours = Math.max(0, (nowMs - createdMs) / 3600000);
    const slaHoursRemaining = Math.round((24 - elapsedHours) * 10) / 10;
    return {
      ...a,
      sla_hours_remaining: slaHoursRemaining,
      customer_preferences: prefsMap.get(String(a.customer_id)) ?? null,
    };
  });

  return NextResponse.json({ ok: true, audits });
}

export async function PATCH(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  if (!isRaahiCrmEnabled()) {
    return NextResponse.json(
      { ok: false, message: "Compare Deals is currently disabled while Raahi is being finalized." },
      { status: 503 }
    );
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    id?: string;
    status?: "pending" | "in_review" | "completed";
    scorecard?: DealAuditScorecard;
  };

  if (!body.id) {
    return NextResponse.json({ ok: false, message: "Missing audit id" }, { status: 400 });
  }

  const patchPayload: Record<string, unknown> = {
    status: body.status || "completed",
    updated_at: new Date().toISOString(),
  };
  if (body.scorecard) {
    patchPayload.scorecard = sanitizeScorecardForCustomer(body.scorecard);
  }

  const patchRes = await fetch(
    `${config.projectUrl}/rest/v1/deal_audit_requests?id=eq.${encodeURIComponent(body.id)}`,
    {
      method: "PATCH",
      headers: headers(config.secretKey, "return=representation"),
      body: JSON.stringify(patchPayload),
      signal: AbortSignal.timeout(6000),
    }
  );

  if (!patchRes.ok) {
    return NextResponse.json({ ok: false, message: "Unable to update Deal Audit." }, { status: 500 });
  }
  const updated = (await patchRes.json()) as Array<Record<string, unknown>>;
  const audit = updated[0];

  // CRM-17-02: Notify client via Resend when scorecard is published
  if ((body.status || "completed") === "completed" && audit?.customer_id && process.env.RESEND_API_KEY) {
    try {
      const acctRes = await fetch(
        `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(String(audit.customer_id))}&select=full_name,email,account_deletion_status&limit=1`,
        { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(4000) }
      );
      if (acctRes.ok) {
        const accts = (await acctRes.json()) as Array<{
          full_name?: string;
          email?: string;
          account_deletion_status?: string | null;
        }>;
        const delStatus = String(accts[0]?.account_deletion_status || "none");
        const clientEmail = delStatus === "pending" || delStatus === "completed" ? undefined : accts[0]?.email;
        const clientName = accts[0]?.full_name || "Traveller";
        if (clientEmail) {
          const siteUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
            ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
            : process.env.NEXT_PUBLIC_SITE_URL || "https://www.searchmyvacation.com";
          const fromEmail = process.env.JOURNEY_LEAD_FROM_EMAIL || "bookings@searchmyvacation.com";
          const verdict = (body.scorecard?.verdict || "Completed").toString();
          const summary = (body.scorecard?.designerSummary || "").toString();
          await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: `Search My Vacation <${fromEmail}>`,
              to: [clientEmail],
              subject: `Your Compare Deals Scorecard is Ready — ${String(audit.destination_name || "Your Trip")}`,
              html: `<p>Dear ${clientName},</p><p>Your Search My Vacation Journey Designer has completed your <strong>Compare Deals</strong> review for <strong>${String(audit.destination_name || "")}</strong>.</p><p><strong>Verdict:</strong> ${verdict}</p>${summary ? `<p><strong>Designer Summary:</strong> ${summary}</p>` : ""}<p><a href="${siteUrl}/my-journeys">View your full scorecard in My Journeys</a></p><p>Warm regards,<br/>Search My Vacation<br/><em>More than a trip, It’s an Experience.</em></p>`,
            }),
            signal: AbortSignal.timeout(5000),
          }).catch(() => {});
        }
      }
    } catch {
      // Non-blocking notification
    }
  }

  return NextResponse.json({ ok: true, audit });
}
