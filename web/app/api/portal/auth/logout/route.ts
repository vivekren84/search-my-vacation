import { NextResponse } from "next/server";
import { clearStaffAuthCookies, verifyCookieMutationCsrf } from "@/lib/portal/staff-session";
import { resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { revokeSupabaseUserSessions } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ") && !verifyCookieMutationCsrf(request)) {
    return NextResponse.json({ ok: false, message: "CSRF origin check failed." }, { status: 403 });
  }

  const caller = await resolveStaffCaller(request);
  if (caller.userId) {
    await revokeSupabaseUserSessions(caller.userId);
  }

  const response = NextResponse.json({ ok: true, message: "Signed out." });
  clearStaffAuthCookies(response);
  return response;
}
