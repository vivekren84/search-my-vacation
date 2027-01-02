import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, noStoreJson, requireStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * GET /api/portal/admin/devices
 * Lists active & recently revoked staff devices grouped by staff user.
 * Restricted strictly to super_admin.
 */
export async function GET(request: Request) {
  const auth = await requireStaffCaller(request, ["super_admin"], { skipActivityBump: true });
  if (!auth.ok) return auth.response;

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database configuration missing." }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const [devicesRes, usersRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/staff_devices?select=id,user_id,platform,device_model,os_version,app_version,login_at,last_active_at,revoked_at,revoke_reason,created_at&order=last_active_at.desc&limit=500`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_users?select=user_id,display_name,role,deactivated_at`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
  ]);

  if (!devicesRes.ok) {
    return noStoreJson({ ok: false, message: "Failed to load staff devices." }, { status: 502 });
  }

  const devices = (await devicesRes.json()) as Array<Record<string, unknown>>;
  const users = usersRes.ok
    ? ((await usersRes.json()) as Array<{ user_id: string; display_name?: string; role?: string; deactivated_at?: string | null }>)
    : [];
  const userMap = new Map(users.map((u) => [u.user_id, u]));

  const enriched = devices.map((d) => {
    const u = userMap.get(String(d.user_id || ""));
    return {
      ...d,
      staffName: u?.display_name || "Portal Staff",
      staffRole: u?.role || "desk_user",
      staffDeactivated: Boolean(u?.deactivated_at),
    };
  });

  return noStoreJson({
    ok: true,
    currentDeviceId: auth.caller.deviceId || null,
    devices: enriched,
  });
}

/**
 * DELETE /api/portal/admin/devices
 * Clears historical revoked staff_devices rows (revoked_at IS NOT NULL).
 * Active sessions are never touched. Restricted strictly to super_admin.
 */
export async function DELETE(request: Request) {
  const auth = await requireStaffCaller(request, ["super_admin"], { skipActivityBump: true });
  if (!auth.ok) return auth.response;

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database configuration missing." }, { status: 500 });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/staff_devices?revoked_at=not.is.null`,
    {
      method: "DELETE",
      headers: getAdminHeaders(config.secretKey, { Prefer: "return=representation" }),
      signal: AbortSignal.timeout(6000),
    }
  );

  if (!res.ok) {
    return noStoreJson({ ok: false, message: "Failed to clear revoked device history." }, { status: 502 });
  }

  const deletedRows = (await res.json().catch(() => [])) as Array<{ id?: string }>;
  return noStoreJson({
    ok: true,
    deletedCount: Array.isArray(deletedRows) ? deletedRows.length : 0,
    message: "Revoked device history cleared.",
  });
}
