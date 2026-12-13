import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { ADMIN_ONLY_ROLES, getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";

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

  const res = await fetch(
    `${config.projectUrl}/rest/v1/membership_plan_configs?select=*&order=plan_code.asc`,
    { method: "GET", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to load membership configs" }, { status: 500 });
  }
  const configs = await res.json();
  return NextResponse.json({ ok: true, configs });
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
    plan_code?: string;
    pricing_paused?: boolean;
    price_inr?: number;
    deal_audit_quota?: number;
    credit_amount_inr?: number;
    min_booking_amount_inr?: number;
    validity_days?: number;
    is_active?: boolean;
  };

  if (!body.plan_code) {
    return NextResponse.json({ ok: false, message: "plan_code is required" }, { status: 400 });
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
    updated_by: caller.userId ?? null,
  };
  if (typeof body.pricing_paused === "boolean") patch.pricing_paused = body.pricing_paused;
  if (typeof body.price_inr === "number") patch.price_inr = Math.max(0, body.price_inr);
  if (typeof body.deal_audit_quota === "number") patch.deal_audit_quota = Math.max(0, Math.floor(body.deal_audit_quota));
  if (typeof body.credit_amount_inr === "number") patch.credit_amount_inr = Math.max(0, body.credit_amount_inr);
  if (typeof body.min_booking_amount_inr === "number") patch.min_booking_amount_inr = Math.max(0, body.min_booking_amount_inr);
  if (typeof body.validity_days === "number") patch.validity_days = Math.max(1, Math.floor(body.validity_days));
  if (typeof body.is_active === "boolean") patch.is_active = body.is_active;

  const res = await fetch(
    `${config.projectUrl}/rest/v1/membership_plan_configs?plan_code=eq.${encodeURIComponent(body.plan_code)}`,
    {
      method: "PATCH",
      headers: { ...getAdminHeaders(config.secretKey), Prefer: "return=representation" },
      body: JSON.stringify(patch),
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to update membership config" }, { status: 500 });
  }
  const updated = await res.json();
  return NextResponse.json({ ok: true, config: updated[0] ?? null });
}
