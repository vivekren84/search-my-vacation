import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import { generateUnsubscribeToken } from "@/lib/raahi/milestone4-service";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({
      ok: true,
      preferences: {
        seasonalNotesOptIn: false,
        windowAlertsOptIn: false,
        dndUnsubscribed: false,
      },
    });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_alert_preferences?customer_id=eq.${encodeURIComponent(
      session.customerId
    )}&limit=1`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const rows = res.ok ? ((await res.json()) as Array<Record<string, unknown>>) : [];
  if (rows.length === 0) {
    return NextResponse.json({
      ok: true,
      preferences: {
        seasonalNotesOptIn: false,
        windowAlertsOptIn: false,
        dndUnsubscribed: false,
      },
    });
  }
  const r = rows[0];
  return NextResponse.json({
    ok: true,
    preferences: {
      seasonalNotesOptIn: Boolean(r.seasonal_notes_opt_in),
      windowAlertsOptIn: Boolean(r.window_alerts_opt_in),
      dndUnsubscribed: Boolean(r.dnd_unsubscribed),
      unsubscribeToken: String(r.unsubscribe_token || ""),
    },
  });
}

export async function PATCH(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    seasonalNotesOptIn?: boolean;
    windowAlertsOptIn?: boolean;
    dndUnsubscribed?: boolean;
  };

  const dnd = Boolean(body.dndUnsubscribed);
  const now = new Date().toISOString();

  await fetch(`${config.projectUrl}/rest/v1/customer_alert_preferences`, {
    method: "POST",
    headers: headers(config.secretKey, "resolution=merge-duplicates"),
    body: JSON.stringify({
      customer_id: session.customerId,
      seasonal_notes_opt_in: dnd ? false : Boolean(body.seasonalNotesOptIn),
      window_alerts_opt_in: dnd ? false : Boolean(body.windowAlertsOptIn),
      dnd_unsubscribed: dnd,
      unsubscribe_token: generateUnsubscribeToken(),
      consent_updated_at: now,
      updated_at: now,
    }),
    signal: AbortSignal.timeout(6000),
  });

  await fetch(`${config.projectUrl}/rest/v1/workspace_customers?auth_user_id=eq.${encodeURIComponent(session.customerId)}`, {
    method: "PATCH",
    headers: headers(config.secretKey),
    body: JSON.stringify({ marketing_opt_out: dnd, updated_at: now }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});

  return NextResponse.json({
    ok: true,
    preferences: {
      seasonalNotesOptIn: dnd ? false : Boolean(body.seasonalNotesOptIn),
      windowAlertsOptIn: dnd ? false : Boolean(body.windowAlertsOptIn),
      dndUnsubscribed: dnd,
    },
  });
}
