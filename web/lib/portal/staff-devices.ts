import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import type { DevicePlatform, MobileDeviceMetadata } from "@/shared/constants";

const DAILY_EXPIRY_MS = 24 * 60 * 60 * 1000;
const ACTIVITY_BUMP_THROTTLE_MS = 3 * 60 * 1000;

function getHeaders(secretKey: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
  };
}

/**
 * Decodes `session_id` from a JWT payload ONLY AFTER signature/validity
 * has been verified by Supabase `/auth/v1/user`.
 */
export function decodeVerifiedJwtSessionId(jwt: string): string | null {
  try {
    const parts = jwt.split(".");
    if (parts.length !== 3 || !parts[1]) return null;
    const json = Buffer.from(parts[1], "base64url").toString("utf8");
    const payload = JSON.parse(json) as { session_id?: string };
    return typeof payload.session_id === "string" && payload.session_id.trim()
      ? payload.session_id.trim()
      : null;
  } catch {
    return null;
  }
}

export async function registerStaffDeviceSession(params: {
  userId: string;
  sessionId: string | null;
  device?: Partial<MobileDeviceMetadata> | null;
  fallbackPlatform?: DevicePlatform;
}): Promise<{ ok: boolean; deviceId?: string; error?: string }> {
  if (!params.sessionId) {
    return { ok: true };
  }
  const config = getSupabaseAdminConfig();
  if (!config) return { ok: true };

  const platform: DevicePlatform =
    params.device?.platform === "android" ||
    params.device?.platform === "ios" ||
    params.device?.platform === "web"
      ? params.device.platform
      : params.fallbackPlatform || "web";

  const deviceInstallId =
    params.device?.deviceInstallId?.trim() ||
    (platform === "web" ? `web:${params.sessionId}` : "");

  if (!deviceInstallId) {
    return { ok: false, error: "deviceInstallId is required for mobile sessions." };
  }

  try {
    const res = await fetch(
      `${config.projectUrl}/rest/v1/rpc/fn_register_staff_device_session`,
      {
        method: "POST",
        headers: getHeaders(config.secretKey),
        body: JSON.stringify({
          p_user_id: params.userId,
          p_session_id: params.sessionId,
          p_device_install_id: deviceInstallId,
          p_platform: platform,
          p_device_model: params.device?.deviceModel?.slice(0, 120) || null,
          p_os_version: params.device?.osVersion?.slice(0, 60) || null,
          p_app_version: params.device?.appVersion?.slice(0, 40) || null,
        }),
        signal: AbortSignal.timeout(6000),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return { ok: false, error: errText || "Device registration failed." };
    }
    const rows = (await res.json()) as Array<{ device_id?: string }>;
    return { ok: true, deviceId: rows?.[0]?.device_id };
  } catch (e: any) {
    return { ok: false, error: e?.message || "Device registration error." };
  }
}

export async function validateStaffDeviceSession(params: {
  userId: string;
  sessionId: string | null;
  authSource: "bearer" | "cookie";
  skipActivityBump?: boolean;
}): Promise<{
  ok: boolean;
  code?: "DEVICE_REVOKED" | "SESSION_EXPIRED_DAILY";
  deviceId?: string;
}> {
  const config = getSupabaseAdminConfig();
  if (!config || !params.sessionId) {
    return { ok: params.authSource === "cookie" };
  }

  const headers = getHeaders(config.secretKey);
  try {
    const res = await fetch(
      `${config.projectUrl}/rest/v1/staff_devices?supabase_session_id=eq.${encodeURIComponent(params.sessionId)}&select=id,user_id,platform,login_at,last_active_at,revoked_at&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    );
    if (!res.ok) {
      return { ok: params.authSource === "cookie" };
    }
    const rows = (await res.json()) as Array<{
      id: string;
      user_id: string;
      platform: DevicePlatform;
      login_at: string;
      last_active_at: string;
      revoked_at: string | null;
    }>;
    const device = rows[0];

    // Grace boundary: ONLY cookie-authenticated web sessions predating staff_devices auto-register once
    if (!device) {
      if (params.authSource === "cookie") {
        const reg = await registerStaffDeviceSession({
          userId: params.userId,
          sessionId: params.sessionId,
          fallbackPlatform: "web",
        });
        return { ok: true, deviceId: reg.deviceId };
      }
      return { ok: false, code: "DEVICE_REVOKED" };
    }

    if (device.user_id !== params.userId || device.revoked_at) {
      return { ok: false, code: "DEVICE_REVOKED" };
    }

    // Strict 24h fixed login_at ceiling on mobile ('android' | 'ios')
    if (device.platform === "android" || device.platform === "ios") {
      const loginMs = Date.parse(device.login_at);
      if (!Number.isFinite(loginMs) || Date.now() - loginMs > DAILY_EXPIRY_MS) {
        await fetch(
          `${config.projectUrl}/rest/v1/staff_devices?id=eq.${encodeURIComponent(device.id)}&revoked_at=is.null`,
          {
            method: "PATCH",
            headers,
            body: JSON.stringify({ revoked_at: new Date().toISOString(), revoke_reason: "daily_expiry" }),
            signal: AbortSignal.timeout(4000),
          }
        ).catch(() => {});
        await fetch(
          `${config.projectUrl}/rest/v1/device_push_tokens?device_id=eq.${encodeURIComponent(device.id)}`,
          {
            method: "PATCH",
            headers,
            body: JSON.stringify({ is_active: false, updated_at: new Date().toISOString() }),
            signal: AbortSignal.timeout(4000),
          }
        ).catch(() => {});
        return { ok: false, code: "SESSION_EXPIRED_DAILY" };
      }
    }

    // Throttled last_active_at bump on real user-initiated requests only
    if (!params.skipActivityBump) {
      const lastActiveMs = Date.parse(device.last_active_at || device.login_at);
      if (!Number.isFinite(lastActiveMs) || Date.now() - lastActiveMs >= ACTIVITY_BUMP_THROTTLE_MS) {
        void fetch(
          `${config.projectUrl}/rest/v1/staff_devices?id=eq.${encodeURIComponent(device.id)}`,
          {
            method: "PATCH",
            headers,
            body: JSON.stringify({ last_active_at: new Date().toISOString() }),
            signal: AbortSignal.timeout(3000),
          }
        ).catch(() => {});
      }
    }

    return { ok: true, deviceId: device.id };
  } catch {
    return { ok: params.authSource === "cookie" };
  }
}

export async function revokeSingleStaffDevice(params: {
  deviceId?: string;
  sessionId?: string | null;
  revokedBy?: string | null;
  reason: string;
}): Promise<boolean> {
  const config = getSupabaseAdminConfig();
  if (!config) return false;
  const headers = getHeaders(config.secretKey);
  const nowIso = new Date().toISOString();

  let targetDeviceId = params.deviceId || null;
  let targetSessionId = params.sessionId || null;
  let targetUserId: string | null = null;

  const lookupFilter = targetDeviceId
    ? `id=eq.${encodeURIComponent(targetDeviceId)}`
    : targetSessionId
      ? `supabase_session_id=eq.${encodeURIComponent(targetSessionId)}`
      : null;

  if (!lookupFilter) return false;

  const lookupRes = await fetch(
    `${config.projectUrl}/rest/v1/staff_devices?${lookupFilter}&select=id,user_id,supabase_session_id&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(4000) }
  ).catch(() => null);
  const rows = lookupRes?.ok ? ((await lookupRes.json()) as Array<{ id: string; user_id: string; supabase_session_id: string }>) : [];
  if (!rows[0]) return false;

  targetDeviceId = rows[0].id;
  targetUserId = rows[0].user_id;
  targetSessionId = rows[0].supabase_session_id;

  await fetch(`${config.projectUrl}/rest/v1/staff_devices?id=eq.${encodeURIComponent(targetDeviceId)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      revoked_at: nowIso,
      revoked_by: params.revokedBy || null,
      revoke_reason: params.reason,
    }),
    signal: AbortSignal.timeout(4000),
  });

  await fetch(`${config.projectUrl}/rest/v1/device_push_tokens?device_id=eq.${encodeURIComponent(targetDeviceId)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ is_active: false, updated_at: nowIso }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});

  if (targetSessionId) {
    await fetch(`${config.projectUrl}/rest/v1/rpc/fn_revoke_auth_session`, {
      method: "POST",
      headers,
      body: JSON.stringify({ p_session_id: targetSessionId }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  }

  // Verified workspace_audit_log columns: actor_id, entity_type, entity_id, event_type, event_data
  await fetch(`${config.projectUrl}/rest/v1/workspace_audit_log`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      actor_id: params.revokedBy || targetUserId,
      entity_type: "staff_device",
      entity_id: targetDeviceId,
      event_type: "staff_session_invalidated",
      event_data: {
        reason: params.reason,
        revoked_device_id: targetDeviceId,
      },
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});

  return true;
}

export async function revokeAllStaffDevicesForUser(params: {
  userId: string;
  revokedBy?: string | null;
  reason: string;
}): Promise<void> {
  const config = getSupabaseAdminConfig();
  if (!config || !params.userId) return;
  const headers = getHeaders(config.secretKey);
  const nowIso = new Date().toISOString();

  await fetch(
    `${config.projectUrl}/rest/v1/staff_devices?user_id=eq.${encodeURIComponent(params.userId)}&revoked_at=is.null`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        revoked_at: nowIso,
        revoked_by: params.revokedBy || null,
        revoke_reason: params.reason,
      }),
      signal: AbortSignal.timeout(5000),
    }
  ).catch(() => {});

  await fetch(
    `${config.projectUrl}/rest/v1/device_push_tokens?user_id=eq.${encodeURIComponent(params.userId)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({ is_active: false, updated_at: nowIso }),
      signal: AbortSignal.timeout(5000),
    }
  ).catch(() => {});
}
