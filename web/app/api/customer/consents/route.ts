import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";

export const runtime = "nodejs";

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: true, logs: [], latestByPurpose: {} });
  }

  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
  };

  const res = await fetch(
    `${config.projectUrl}/rest/v1/consent_logs?user_id=eq.${encodeURIComponent(session.customerId)}&order=created_at.desc&limit=50`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  const logs = res.ok ? ((await res.json()) as Array<Record<string, any>>) : [];
  const latestByPurpose: Record<string, { action: string; notice_version: string; created_at: string }> = {};
  for (const row of logs) {
    const p = String(row.purpose || "");
    if (p && !latestByPurpose[p]) {
      latestByPurpose[p] = {
        action: String(row.action),
        notice_version: String(row.notice_version || "dpdp-2025-v1"),
        created_at: String(row.created_at),
      };
    }
  }

  return NextResponse.json({ ok: true, logs, latestByPurpose });
}

export async function POST(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    purpose?: string;
    noticeVersion?: string;
    action?: "granted" | "withdrawn";
    channel?: string;
  };

  if (!body.purpose?.trim() || (body.action !== "granted" && body.action !== "withdrawn")) {
    return NextResponse.json({ ok: false, message: "purpose and action (granted|withdrawn) are required." }, { status: 400 });
  }

  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };

  const res = await fetch(`${config.projectUrl}/rest/v1/consent_logs`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      user_id: session.customerId,
      purpose: body.purpose.trim(),
      notice_version: (body.noticeVersion || "dpdp-2025-v1").trim(),
      action: body.action,
      channel: (body.channel || "web_portal").trim(),
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to record consent." }, { status: 500 });
  }
  const saved = (await res.json()) as Array<Record<string, unknown>>;
  return NextResponse.json({ ok: true, consent: saved[0] });
}
