import { noStoreJson, requireStaffCaller } from "@/lib/portal/trip-helpers";
import { revokeSingleStaffDevice } from "@/lib/portal/staff-devices";

export const runtime = "nodejs";

/**
 * POST /api/portal/admin/devices/[id]/revoke
 * Immediately revokes a single staff device session + deactivates its push token.
 * Restricted strictly to super_admin.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCaller(request, ["super_admin"], { skipActivityBump: true });
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return noStoreJson({ ok: false, message: "Device id is required." }, { status: 400 });
  }

  const ok = await revokeSingleStaffDevice({
    deviceId: id.trim(),
    revokedBy: auth.caller.userId,
    reason: "admin_revoked",
  });

  if (!ok) {
    return noStoreJson({ ok: false, message: "Device not found." }, { status: 404 });
  }

  return noStoreJson({ ok: true, message: "Device session revoked and forced signed out." });
}
