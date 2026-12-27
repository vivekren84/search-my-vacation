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
import { getAdminHeaders } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as { refreshToken?: string };
  const cookieRefresh = parseCookieValue(request.headers.get("cookie"), STAFF_REFRESH_COOKIE);
  const usingCookie = !body.refreshToken && Boolean(cookieRefresh);

  if (usingCookie && !verifyCookieMutationCsrf(request)) {
    return NextResponse.json({ ok: false, message: "CSRF origin check failed." }, { status: 403 });
  }

  const refreshToken = body.refreshToken?.trim() || cookieRefresh;
  if (!refreshToken) {
    return NextResponse.json({ ok: false, message: "Refresh token required." }, { status: 401 });
  }

  const refreshed = await refreshSupabaseStaffSession(refreshToken);
  if (!refreshed.success || !refreshed.accessToken || !refreshed.refreshToken || !refreshed.user?.id) {
    const res = NextResponse.json({ ok: false, message: "Session expired. Please sign in again." }, { status: 401 });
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
      const res = NextResponse.json(
        { ok: false, message: "Account has been deactivated or lacks staff access." },
        { status: 403 }
      );
      clearStaffAuthCookies(res);
      return res;
    }
  }

  const response = NextResponse.json({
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
