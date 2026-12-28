import { NextResponse } from "next/server";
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

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { refreshToken?: string };
  const cookieRefresh = parseCookieValue(request.headers.get("cookie"), STAFF_REFRESH_COOKIE);
  const usingCookie = !body.refreshToken && Boolean(cookieRefresh);

  if (usingCookie && !verifyCookieMutationCsrf(request)) {
    return noStoreJson({ ok: false, message: "CSRF origin check failed." }, { status: 403 });
  }

  const refreshToken = body.refreshToken?.trim() || cookieRefresh;
  if (!refreshToken) {
    return noStoreJson({ ok: false, message: "Refresh token required." }, { status: 401 });
  }

  const refreshed = await refreshSupabaseStaffSession(refreshToken);
  if (!refreshed.success || !refreshed.accessToken || !refreshed.refreshToken || !refreshed.user?.id) {
    const res = noStoreJson({ ok: false, message: "Session expired. Please sign in again." }, { status: 401 });
    clearStaffAuthCookies(res);
    return res;
  }

  const config = getSupabaseAdminConfig();
  if (config) {
    const wuRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_users?user_id=eq.${encodeURIComponent(refreshed.user.id)}&deactivated_at=is.null&select=user_id,role,display_name&limit=1`,
      { method: "GET", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
    ).catch(() => null);

    const wuRows = wuRes?.ok ? ((await wuRes.json()) as Array<{ user_id?: string }>) : [];
    if (!wuRows[0]?.user_id) {
      await revokeSupabaseUserSessions(refreshed.user.id);
      const res = noStoreJson(
        { ok: false, message: "Account has been deactivated or lacks staff access." },
        { status: 403 }
      );
      clearStaffAuthCookies(res);
      return res;
    }

    // Enforce revoked_at IS NULL and 24h login_at ceiling without resetting login_at or bumping last_active_at
    const sessionId = decodeVerifiedJwtSessionId(refreshed.accessToken);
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
  }

  const response = noStoreJson({
    ok: true,
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiresIn: refreshed.expiresIn || 3600,
  });
  setStaffAuthCookies(response, {
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiresIn: refreshed.expiresIn,
  });
  return response;
}
