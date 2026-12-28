import { createRemoteJWKSet, jwtVerify } from "jose";
import { checkCustomerAccountConflict, getSupabaseAdminConfig, mintSupabaseStaffSessionByEmail } from "@/lib/supabase/admin";
import { decodeVerifiedJwtSessionId, registerStaffDeviceSession } from "@/lib/portal/staff-devices";
import { getAdminHeaders, noStoreJson } from "@/lib/portal/trip-helpers";
import type { MobileDeviceMetadata } from "@/shared/constants";

export const runtime = "nodejs";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const ALLOWED_ISSUERS = new Set(["https://accounts.google.com", "accounts.google.com"]);
const MAX_ID_TOKEN_AGE_SECONDS = 300; // 5 minutes

export async function POST(request: Request) {
  try {
    const allowedClientIds = (process.env.GOOGLE_OAUTH_ALLOWED_CLIENT_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (allowedClientIds.length === 0) {
      return noStoreJson(
        { ok: false, message: "Google mobile sign-in is not configured on the server." },
        { status: 500 }
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      idToken?: string;
      nonce?: string;
      device?: Partial<MobileDeviceMetadata>;
    };

    const idToken = body.idToken?.trim();
    if (!idToken) {
      return noStoreJson({ ok: false, message: "idToken is required." }, { status: 400 });
    }

    const deviceInstallId = body.device?.deviceInstallId?.trim();
    const platform = body.device?.platform;
    if (!deviceInstallId || (platform !== "android" && platform !== "ios")) {
      return noStoreJson(
        { ok: false, message: "Valid mobile device metadata (deviceInstallId and android/ios platform) is required." },
        { status: 400 }
      );
    }

    // 1. Cryptographic Google JWKS verification
    const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
      audience: allowedClientIds,
    });

    if (!payload.iss || !ALLOWED_ISSUERS.has(payload.iss)) {
      return noStoreJson({ ok: false, message: "Invalid Google token issuer." }, { status: 401 });
    }
    if (payload.email_verified !== true || typeof payload.email !== "string") {
      return noStoreJson({ ok: false, message: "Verified Google email is required." }, { status: 401 });
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (
      typeof payload.iat !== "number" ||
      nowSec - payload.iat < -60 ||
      nowSec - payload.iat > MAX_ID_TOKEN_AGE_SECONDS
    ) {
      return noStoreJson({ ok: false, message: "Google ID token is too old. Please try again." }, { status: 401 });
    }

    if (body.nonce && payload.nonce !== body.nonce) {
      return noStoreJson({ ok: false, message: "Google token nonce mismatch." }, { status: 401 });
    }

    const normalizedEmail = payload.email.trim().toLowerCase();

    // 2. Mutual exclusion & active workspace_users gate BEFORE minting any Supabase session
    const customerConflict = await checkCustomerAccountConflict({ email: normalizedEmail });
    if (customerConflict.conflict) {
      return noStoreJson(
        { ok: false, message: "Access denied. Customer accounts cannot access the Staff Portal." },
        { status: 403 }
      );
    }

    const config = getSupabaseAdminConfig();
    if (!config) {
      return noStoreJson({ ok: false, message: "Database configuration missing." }, { status: 500 });
    }
    const headers = getAdminHeaders(config.secretKey);

    const authRes = await fetch(`${config.projectUrl}/auth/v1/admin/users?per_page=200`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!authRes.ok) {
      return noStoreJson({ ok: false, message: "Unable to verify staff directory." }, { status: 502 });
    }
    const authData = (await authRes.json()) as { users?: Array<{ id: string; email?: string; user_metadata?: any }> };
    const authUser = (authData.users || []).find((u) => u.email?.trim().toLowerCase() === normalizedEmail);
    if (!authUser?.id) {
      return noStoreJson(
        { ok: false, message: "Account not recognized. Staff portal is invite-only." },
        { status: 403 }
      );
    }

    const wuRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_users?user_id=eq.${encodeURIComponent(authUser.id)}&deactivated_at=is.null&select=user_id,role,display_name,registered_mobile&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const wuRows = wuRes.ok
      ? ((await wuRes.json()) as Array<{ user_id?: string; role?: string; display_name?: string; registered_mobile?: string }>)
      : [];
    const wu = wuRows[0];
    if (!wu?.user_id || !wu?.role) {
      return noStoreJson(
        { ok: false, message: "Account is deactivated or lacks active staff authorization." },
        { status: 403 }
      );
    }

    // 3. Mint Supabase session cleanly (never auto-creates auth.users)
    const minted = await mintSupabaseStaffSessionByEmail(normalizedEmail);
    if (!minted.success || !minted.accessToken || !minted.refreshToken) {
      return noStoreJson(
        { ok: false, message: minted.error || "Unable to establish staff session." },
        { status: 403 }
      );
    }

    const sessionId = decodeVerifiedJwtSessionId(minted.accessToken);
    const reg = await registerStaffDeviceSession({
      userId: wu.user_id,
      sessionId,
      device: {
        deviceInstallId,
        platform,
        deviceModel: body.device?.deviceModel,
        osVersion: body.device?.osVersion,
        appVersion: body.device?.appVersion,
      },
      fallbackPlatform: platform,
    });

    if (!reg.ok) {
      return noStoreJson({ ok: false, message: reg.error || "Device registration failed." }, { status: 400 });
    }

    return noStoreJson({
      ok: true,
      accessToken: minted.accessToken,
      refreshToken: minted.refreshToken,
      expiresIn: minted.expiresIn || 3600,
      sessionId,
      deviceId: reg.deviceId || null,
      staff: {
        userId: wu.user_id,
        fullName: wu.display_name || authUser.user_metadata?.full_name || normalizedEmail.split("@")[0],
        email: normalizedEmail,
        role: wu.role.toLowerCase().trim(),
        phoneE164: wu.registered_mobile || "",
      },
    });
  } catch {
    return noStoreJson({ ok: false, message: "Google sign-in verification failed." }, { status: 401 });
  }
}
