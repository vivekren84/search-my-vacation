import { clearStaffAuthCookies, verifyCookieMutationCsrf } from "@/lib/portal/staff-session";
import { noStoreJson, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { revokeSingleStaffDevice } from "@/lib/portal/staff-devices";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ") && !verifyCookieMutationCsrf(request)) {
    return noStoreJson({ ok: false, message: "CSRF origin check failed." }, { status: 403 });
  }

  // Revoke ONLY the caller's current device session (do not wipe other phones/web sessions)
  const caller = await resolveStaffCaller(request, { skipActivityBump: true });
  if (caller.deviceId || caller.sessionId) {
    await revokeSingleStaffDevice({
      deviceId: caller.deviceId || undefined,
      sessionId: caller.sessionId,
      revokedBy: caller.userId,
      reason: "user_logout",
    });
  }

  const response = noStoreJson({ ok: true, message: "Signed out." });
  clearStaffAuthCookies(response);
  return response;
}
