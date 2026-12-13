import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token")?.trim();
  if (!token) {
    return NextResponse.json({ ok: false, message: "Missing unsubscribe token." }, { status: 400 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured." }, { status: 500 });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_alert_preferences?unsubscribe_token=eq.${encodeURIComponent(
      token
    )}`,
    {
      method: "PATCH",
      headers: {
        apikey: config.secretKey,
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/json",
        Prefer: "return=representation",
      },
      body: JSON.stringify({
        seasonal_notes_opt_in: false,
        window_alerts_opt_in: false,
        dnd_unsubscribed: true,
        consent_updated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(6000),
    }
  );

  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Could not process unsubscribe." }, { status: 500 });
  }

  const updatedPrefs = (await res.json().catch(() => [])) as Array<{ customer_id?: string }>;
  if (updatedPrefs[0]?.customer_id) {
    await fetch(
      `${config.projectUrl}/rest/v1/workspace_customers?auth_user_id=eq.${encodeURIComponent(updatedPrefs[0].customer_id)}`,
      {
        method: "PATCH",
        headers: {
          apikey: config.secretKey,
          Authorization: `Bearer ${config.secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ marketing_opt_out: true, updated_at: new Date().toISOString() }),
        signal: AbortSignal.timeout(4000),
      }
    ).catch(() => {});
  }

  return new NextResponse(
    `<!DOCTYPE html><html><body style="font-family:sans-serif;max-width:520px;margin:48px auto;padding:24px;text-align:center;"><h2>Unsubscribed</h2><p>You have been unsubscribed from Search My Vacation seasonal travel notes and window alerts.</p><a href="/" style="color:#F36523;">Return to Search My Vacation</a></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
