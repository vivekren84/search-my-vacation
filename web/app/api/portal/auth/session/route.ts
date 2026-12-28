import { NextResponse } from "next/server";
import { getSupabaseAdminConfig, refreshSupabaseStaffSession, revokeSupabaseUserSessions } from "@/lib/supabase/admin";
import {
  clearStaffAuthCookies,
  parseCookieValue,
  setStaffAuthCookies,
  STAFF_REFRESH_COOKIE,
} from "@/lib/portal/staff-session";
import { getAdminHeaders, noStoreJson, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request, { skipActivityBump: true });
  if (caller.authStatus === 200 && caller.email) {
    return noStoreJson({
      ok: true,
      staff: {
        userId: caller.userId,
        fullName: caller.displayName,
        email: caller.email,
        role: caller.role,
      },
    });
  }

  // Attempt transparent cookie refresh if access token expired
  const refreshToken = parseCookieValue(request.headers.get("cookie"), STAFF_REFRESH_COOKIE);
  if (!refreshToken) {
    return noStoreJson({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const refreshed = await refreshSupabaseStaffSession(refreshToken);
  if (!refreshed.success || !refreshed.accessToken || !refreshed.refreshToken || !refreshed.user?.id) {
    const res = noStoreJson({ ok: false, message: "Unauthorized" }, { status: 401 });
    clearStaffAuthCookies(res);
    return res;
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database not configured." }, { status: 500 });
  }

  const wuRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_users?user_id=eq.${encodeURIComponent(refreshed.user.id)}&deactivated_at=is.null&select=user_id,role,display_name&limit=1`,
    { method: "GET", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  ).catch(() => null);

  const wuRows = wuRes?.ok ? ((await wuRes.json()) as Array<{ user_id?: string; role?: string; display_name?: string }>) : [];
  const wu = wuRows[0];
  if (!wu?.user_id || !wu?.role) {
    await revokeSupabaseUserSessions(refreshed.user.id);
    const res = noStoreJson({ ok: false, message: "Forbidden: active staff access required." }, { status: 403 });
    clearStaffAuthCookies(res);
    return res;
  }

  const response = noStoreJson({
    ok: true,
    staff: {
      userId: wu.user_id,
      fullName: wu.display_name || refreshed.user.user_metadata?.full_name || refreshed.user.email?.split("@")[0] || "Portal Staff",
      email: (refreshed.user.email || "").toLowerCase().trim(),
      role: wu.role.toLowerCase().trim(),
    },
  });
  setStaffAuthCookies(response, {
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken,
    expiresIn: refreshed.expiresIn,
  });
  return response;
}
