import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, noStoreJson, requireStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

const EXPO_TOKEN_RX = /^ExponentPushToken\[[A-Za-z0-9._-]+\]$/;

/**
 * POST /api/portal/mobile/push-token
 * Registers or reassigns an Expo push token to the caller's verified active staff_devices row.
 * Does NOT bump staff_devices.last_active_at.
 */
export async function POST(request: Request) {
  const auth = await requireStaffCaller(request, undefined, { skipActivityBump: true });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as {
    expoPushToken?: string;
    platform?: string;
  };

  const token = body.expoPushToken?.trim() || "";
  const platform = body.platform;

  if (!EXPO_TOKEN_RX.test(token)) {
    return noStoreJson({ ok: false, message: "Invalid Expo push token format." }, { status: 400 });
  }
  if (platform !== "android" && platform !== "ios") {
    return noStoreJson({ ok: false, message: "platform must be 'android' or 'ios'." }, { status: 400 });
  }
  if (!auth.caller.deviceId || !auth.caller.userId) {
    return noStoreJson({ ok: false, message: "Active mobile device session required." }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database configuration missing." }, { status: 500 });
  }

  const nowIso = new Date().toISOString();

  // Deactivate prior active push tokens on this device_id when token rotates
  await fetch(
    `${config.projectUrl}/rest/v1/device_push_tokens?device_id=eq.${encodeURIComponent(auth.caller.deviceId)}&expo_push_token=neq.${encodeURIComponent(token)}&is_active=eq.true`,
    {
      method: "PATCH",
      headers: getAdminHeaders(config.secretKey),
      body: JSON.stringify({
        is_active: false,
        last_error: "rotated",
        updated_at: nowIso,
      }),
      signal: AbortSignal.timeout(4000),
    }
  ).catch(() => {});

  // Upsert on expo_push_token so a shared/re-issued phone reassigns ownership cleanly
  const res = await fetch(
    `${config.projectUrl}/rest/v1/device_push_tokens?on_conflict=expo_push_token`,
    {
      method: "POST",
      headers: getAdminHeaders(config.secretKey, {
        Prefer: "resolution=merge-duplicates,return=representation",
      }),
      body: JSON.stringify({
        user_id: auth.caller.userId,
        device_id: auth.caller.deviceId,
        expo_push_token: token,
        platform,
        is_active: true,
        last_error: null,
        updated_at: nowIso,
      }),
      signal: AbortSignal.timeout(5000),
    }
  );

  if (!res.ok) {
    return noStoreJson({ ok: false, message: "Failed to register push token." }, { status: 502 });
  }

  return noStoreJson({ ok: true, message: "Push token registered." });
}

/**
 * DELETE /api/portal/mobile/push-token
 * Deactivates the caller's Expo push token on logout.
 */
export async function DELETE(request: Request) {
  const auth = await requireStaffCaller(request, undefined, { skipActivityBump: true });
  if (!auth.ok) return auth.response;

  const body = (await request.json().catch(() => ({}))) as { expoPushToken?: string };
  const token = body.expoPushToken?.trim();

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database configuration missing." }, { status: 500 });
  }

  const filter = token
    ? `expo_push_token=eq.${encodeURIComponent(token)}&user_id=eq.${encodeURIComponent(auth.caller.userId || "")}`
    : auth.caller.deviceId
      ? `device_id=eq.${encodeURIComponent(auth.caller.deviceId)}`
      : null;

  if (!filter) {
    return noStoreJson({ ok: true });
  }

  await fetch(`${config.projectUrl}/rest/v1/device_push_tokens?${filter}`, {
    method: "PATCH",
    headers: getAdminHeaders(config.secretKey),
    body: JSON.stringify({ is_active: false, updated_at: new Date().toISOString() }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});

  return noStoreJson({ ok: true, message: "Push token deactivated." });
}
