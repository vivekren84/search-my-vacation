import {
  getSupabaseAdminConfig,
  refreshSupabaseStaffSession,
  revokeSupabaseUserSessions,
} from "@/lib/supabase/admin";
import {
  clearStaffAuthCookies,
  parseCookieValue,
  setStaffAuthCookies,
  STAFF_REFRESH_COOKIE,
  verifyCookieMutationCsrf,
} from "@/lib/portal/staff-session";
import { getAdminHeaders, noStoreJson } from "@/lib/portal/trip-helpers";
import { decodeVerifiedJwtSessionId, validateStaffDeviceSession } from "@/lib/portal/staff-devices";
import type { MobileDeviceMetadata, StaffAuthSessionResponse, StaffRefreshRequest } from "@/shared/constants";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as StaffRefreshRequest;
  const cookieRefresh = parseCookieValue(request.headers.get("cookie"), STAFF_REFRESH_COOKIE);
  const usingCookie = !body.refreshToken && Boolean(cookieRefresh);

  if (usingCookie && !verifyCookieMutationCsrf(request)) {
    return noStoreJson({ ok: false, message: "CSRF origin check failed." }, { status: 403 });
  }

  const refreshToken = body.refreshToken?.trim() || cookieRefresh;
  if (!refreshToken) {
    return noStoreJson({ ok: false, message: "Refresh token required." }, { status: 401 });
  }

  const device: Partial<MobileDeviceMetadata> | undefined =
    body.device && typeof body.device === "object" ? body.device : undefined;

  const refreshed = await refreshSupabaseStaffSession(refreshToken);
  if (!refreshed.success || !refreshed.accessToken || !refreshed.refreshToken || !refreshed.user?.id) {
    const res = noStoreJson({ ok: false, message: "Session expired. Please sign in again." }, { status: 401 });
    clearStaffAuthCookies(res);
    return res;
  }

  const sessionId = decodeVerifiedJwtSessionId(refreshed.accessToken);
  let deviceId: string | null = null;
  let staffPayload: StaffAuthSessionResponse["staff"] | undefined;

  const config = getSupabaseAdminConfig();
  if (config) {
    const headers = getAdminHeaders(config.secretKey);
    const wuRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_users?user_id=eq.${encodeURIComponent(refreshed.user.id)}&deactivated_at=is.null&select=user_id,role,display_name&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ).catch(() => null);

    const wuRows = wuRes?.ok
      ? ((await wuRes.json()) as Array<{ user_id?: string; role?: string; display_name?: string }>)
      : [];
    const wu = wuRows[0];
    if (!wu?.user_id) {
      await revokeSupabaseUserSessions(refreshed.user.id);
      const res = noStoreJson(
        { ok: false, message: "Account has been deactivated or lacks staff access." },
        { status: 403 }
      );
      clearStaffAuthCookies(res);
      return res;
    }

    staffPayload = {
      userId: wu.user_id,
      fullName: wu.display_name || refreshed.user.email || "Portal Staff",
      email: refreshed.user.email || "",
      role: wu.role || "desk_user",
    };

    // Enforce revoked_at IS NULL and 24h login_at ceiling without resetting login_at or bumping last_active_at
    const deviceCheck = await validateStaffDeviceSession({
      userId: refreshed.user.id,
      sessionId,
      authSource: usingCookie ? "cookie" : "bearer",
      skipActivityBump: true,
    });
    if (!deviceCheck.ok) {
      const res = noStoreJson(
        {
          ok: false,
          code: deviceCheck.code || "DEVICE_REVOKED",
          message:
            deviceCheck.code === "SESSION_EXPIRED_DAILY"
              ? "Daily 24-hour session expired. Please sign in again."
              : "Device session has been revoked. Please sign in again.",
        },
        { status: 401 }
      );
      clearStaffAuthCookies(res);
      return res;
    }
    deviceId = deviceCheck.deviceId || null;

    // Optional non-security device display metadata update (never resets login_at or bypasses revocation)
    if (deviceId && device && (device.deviceModel || device.osVersion || device.appVersion)) {
      const metaPatch: Record<string, string> = {};
      if (device.deviceModel) metaPatch.device_model = String(device.deviceModel).slice(0, 120);
      if (device.osVersion) metaPatch.os_version = String(device.osVersion).slice(0, 60);
      if (device.appVersion) metaPatch.app_version = String(device.appVersion).slice(0, 40);
      void fetch(
        `${config.projectUrl}/rest/v1/staff_devices?id=eq.${encodeURIComponent(deviceId)}&revoked_at=is.null`,
        {
          method: "PATCH",
          headers,
          body: JSON.stringify(metaPatch),
          signal: AbortSignal.timeout(3000),
        }
      ).catch(() => {});
    }
  }

  const responsePayload: StaffAuthSessionResponse = {
    ok: true,
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiresIn: refreshed.expiresIn || 3600,
    sessionId,
    deviceId,
    ...(staffPayload ? { staff: staffPayload } : {}),
  };

  const response = noStoreJson(responsePayload);
  setStaffAuthCookies(response, {
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiresIn: refreshed.expiresIn,
  });
  return response;
}
