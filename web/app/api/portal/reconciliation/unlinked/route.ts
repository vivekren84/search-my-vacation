import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { ADMIN_ONLY_ROLES, getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_ONLY_ROLES.has(caller.role)) {
    return NextResponse.json({ ok: false, message: "Admin access required" }, { status: 403 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/zoho_unlinked_webhooks?status=eq.pending&order=created_at.desc&limit=100`,
    { method: "GET", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  const items = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, items });
}

export async function PATCH(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_ONLY_ROLES.has(caller.role)) {
    return NextResponse.json({ ok: false, message: "Admin access required" }, { status: 403 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    id?: string;
    action?: "link" | "ignore";
    linkedTripId?: string;
  };
  if (!body.id || !body.action) {
    return NextResponse.json({ ok: false, message: "id and action are required" }, { status: 400 });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/zoho_unlinked_webhooks?id=eq.${encodeURIComponent(body.id)}`,
    {
      method: "PATCH",
      headers: getAdminHeaders(config.secretKey),
      body: JSON.stringify({
        status: body.action === "link" ? "linked" : "ignored",
        linked_trip_id: body.action === "link" ? body.linkedTripId || null : null,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    }
  );
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to update unlinked webhook" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
