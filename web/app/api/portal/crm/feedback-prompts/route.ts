import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * NH-06: Automated Post-Trip Feedback & Review Routing (48h post-completion).
 * Idempotent: selects only Completed trips where feedback_prompt_sent_at IS NULL.
 */
export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const cutoffIso = new Date(Date.now() - 48 * 3_600_000).toISOString().slice(0, 10);
  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&deal_stage=eq.Completed&feedback_prompt_sent_at=is.null&end_date=lte.${cutoffIso}&select=id,deal_reference_id,destination,end_date,workspace_customers(primary_name,primary_email,is_archived)&order=end_date.asc&limit=50`,
    { headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  const eligible = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, eligible });
}

export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const cutoffIso = new Date(Date.now() - 48 * 3_600_000).toISOString().slice(0, 10);
  const origin = new URL(request.url).origin;

  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&deal_stage=eq.Completed&feedback_prompt_sent_at=is.null&end_date=lte.${cutoffIso}&select=id,deal_reference_id,destination,end_date,workspace_customers(primary_name,primary_email,is_archived)&limit=25`,
    { headers, signal: AbortSignal.timeout(5000) }
  );
  const eligible: Array<Record<string, any>> = res.ok ? await res.json() : [];
  let sentCount = 0;

  for (const t of eligible) {
    const cust = t.workspace_customers || {};
    if (cust.is_archived) continue;
    const email = cust.primary_email;
    const nowIso = new Date().toISOString();

    if (email && process.env.RESEND_API_KEY) {
      const linksHtml = [5, 4, 3, 2, 1]
        .map(
          (r) =>
            `<a href="${origin}/api/public/trip-feedback?tripId=${encodeURIComponent(t.id)}&rating=${r}" style="display:inline-block;margin:4px;padding:8px 14px;background:#F36523;color:#fff;text-decoration:none;border-radius:999px;font-weight:bold;">${r} ★</a>`
        )
        .join("");

      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: "Search My Vacation <bookings@searchmyvacation.com>",
          to: [email],
          subject: `Welcome home from ${t.destination || "your journey"}! How was your experience?`,
          html: `<div style="font-family:sans-serif;color:#231F1D;">
            <h2>Welcome Home, ${cust.primary_name || "Traveller"}!</h2>
            <p>We hope your journey to <strong>${t.destination || "your destination"}</strong> (${t.deal_reference_id || ""}) left lasting memories.</p>
            <p>Tap a rating below to share quick feedback:</p>
            <div>${linksHtml}</div>
          </div>`,
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }

    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(t.id)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ feedback_prompt_sent_at: nowIso }),
      signal: AbortSignal.timeout(4000),
    });

    sentCount++;
  }

  return NextResponse.json({ ok: true, sentCount });
}
