import crypto from "node:crypto";
import { AUTHORIZED_STAFF_ACCOUNTS, portalOtpStore, findStaffByEmailOrPhone } from "../store";
import {
  getSupabaseStaffUserByEmailOrPhone,
  mintSupabaseStaffSessionByEmail,
} from "@/lib/supabase/admin";
import { setStaffAuthCookies } from "@/lib/portal/staff-session";
import { decodeVerifiedJwtSessionId, registerStaffDeviceSession } from "@/lib/portal/staff-devices";
import { noStoreJson } from "@/lib/portal/trip-helpers";
import type { MobileDeviceMetadata } from "@/shared/constants";

export const runtime = "nodejs";

function safeCodeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { identifier, code, device } = body as {
      identifier?: string;
      code?: string;
      device?: Partial<MobileDeviceMetadata>;
    };

    if (!identifier || typeof identifier !== "string" || !code || typeof code !== "string") {
      return noStoreJson(
        { ok: false, message: "Identifier and verification code are required." },
        { status: 400 }
      );
    }

    let staff = findStaffByEmailOrPhone(identifier);

    // Fallback lookup in Supabase auth.users & workspace_users
    if (!staff) {
      const dbStaff = await getSupabaseStaffUserByEmailOrPhone(identifier);
      if (dbStaff) {
        AUTHORIZED_STAFF_ACCOUNTS[dbStaff.email.toLowerCase()] = dbStaff;
        staff = dbStaff;
      }
    }

    if (!staff) {
      return noStoreJson(
        { ok: false, message: "Account not recognized. Traveller accounts opening soon" },
        { status: 404 }
      );
    }

    // Try looking up challenge by email or phone
    const challenge =
      portalOtpStore.getChallenge(staff.email) || portalOtpStore.getChallenge(staff.phoneE164);

    const inputCode = code.trim();

    const preprodTestCode =
      process.env.VERCEL_ENV === "preview" ? process.env.PREPROD_TEST_OTP_CODE?.trim() || "" : "";
    const preprodTestEmail = process.env.PREPROD_TEST_OTP_EMAIL?.trim().toLowerCase() || "";
    const isPreprodTestMatch =
      Boolean(preprodTestCode) &&
      (!preprodTestEmail || preprodTestEmail === staff.email.toLowerCase()) &&
      safeCodeEqual(inputCode, preprodTestCode);

    const isLocalDevMatch =
      process.env.VERCEL_ENV !== "production" &&
      process.env.VERCEL_ENV !== "preview" &&
      process.env.NODE_ENV !== "production" &&
      safeCodeEqual(inputCode, "123456");

    const isChallengeMatch = Boolean(challenge && safeCodeEqual(challenge.code, inputCode));

    if (isChallengeMatch || isPreprodTestMatch || isLocalDevMatch) {
      // Clear challenge BEFORE minting so OTP cannot be replayed
      portalOtpStore.deleteChallenge(staff.email);
      portalOtpStore.deleteChallenge(staff.phoneE164);

      if (staff.status === "Inactive" || staff.deactivatedAt) {
        return noStoreJson(
          { ok: false, message: "Account has been deactivated. Please contact your Super Administrator." },
          { status: 403 }
        );
      }

      const minted = await mintSupabaseStaffSessionByEmail(staff.email);
      if (!minted.success || !minted.accessToken || !minted.refreshToken) {
        return noStoreJson(
          { ok: false, message: minted.error || "Unable to establish verified staff session." },
          { status: 403 }
        );
      }

      const sessionId = decodeVerifiedJwtSessionId(minted.accessToken);
      let deviceId: string | null = null;
      if (minted.user?.id) {
        const reg = await registerStaffDeviceSession({
          userId: minted.user.id,
          sessionId,
          device,
          fallbackPlatform: device?.platform === "android" || device?.platform === "ios" ? device.platform : "web",
        });
        if (!reg.ok) {
          return noStoreJson({ ok: false, message: reg.error || "Device registration failed." }, { status: 400 });
        }
        deviceId = reg.deviceId || null;
      }

      const response = noStoreJson({
        ok: true,
        accessToken: minted.accessToken,
        refreshToken: minted.refreshToken,
        expiresIn: minted.expiresIn || 3600,
        sessionId,
        deviceId,
        staff: {
          userId: minted.user?.id || null,
          fullName: staff.fullName,
          email: staff.email,
          role: staff.role,
          phoneE164: staff.phoneE164,
        },
      });
      setStaffAuthCookies(response, {
        accessToken: minted.accessToken,
        refreshToken: minted.refreshToken,
        expiresIn: minted.expiresIn,
      });
      return response;
    }

    if (challenge) {
      challenge.attempts += 1;
      if (challenge.attempts >= 5) {
        portalOtpStore.deleteChallenge(staff.email);
        portalOtpStore.deleteChallenge(staff.phoneE164);
        return noStoreJson(
          { ok: false, message: "Maximum verification attempts exceeded. Please request a new code." },
          { status: 429 }
        );
      }
    }

    return noStoreJson(
      { ok: false, message: "Invalid verification code. Please check your email or phone and try again." },
      { status: 400 }
    );
  } catch (err: any) {
    console.error("Portal OTP verify error:", err);
    return noStoreJson(
      { ok: false, message: "Verification failed. Please try again." },
      { status: 500 }
    );
  }
}
