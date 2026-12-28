import { AUTHORIZED_STAFF_ACCOUNTS, findStaffByEmailOrPhone } from "../otp/store";
import {
  getSupabaseAdminConfig,
  getSupabaseStaffUserByEmailOrPhone,
  verifySupabaseUserPassword,
} from "@/lib/supabase/admin";
import { setStaffAuthCookies } from "@/lib/portal/staff-session";
import { decodeVerifiedJwtSessionId, registerStaffDeviceSession } from "@/lib/portal/staff-devices";
import { noStoreJson } from "@/lib/portal/trip-helpers";
import type { MobileDeviceMetadata } from "@/shared/constants";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { identifier, password, device } = body as {
      identifier?: string;
      password?: string;
      device?: Partial<MobileDeviceMetadata>;
    };

    if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
      return noStoreJson(
        { ok: false, message: "Please enter your email or registered mobile number." },
        { status: 400 }
      );
    }

    if (!password || typeof password !== "string" || !password.trim()) {
      return noStoreJson(
        { ok: false, message: "Please enter your password." },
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
      // EXACT PO MANDATED MESSAGE
      return noStoreJson(
        { ok: false, message: "Account not recognized. Traveller accounts opening soon" },
        { status: 404 }
      );
    }

    if (staff.status === "Inactive" || staff.deactivatedAt) {
      return noStoreJson(
        { ok: false, message: "Account has been deactivated. Please contact your Super Administrator." },
        { status: 403 }
      );
    }

    const inputPass = password.trim();
    const hasSupabaseConfig = Boolean(getSupabaseAdminConfig());

    // 1. Attempt live cryptographic password verification via Supabase GoTrue Auth
    const authVerify = await verifySupabaseUserPassword(staff.email, inputPass);

    let isPasswordValid = false;
    let requiresPasswordChange = false;

    if (authVerify.success && authVerify.accessToken && authVerify.refreshToken) {
      isPasswordValid = true;
      if (inputPass === "TemporaryDefaultPass#2026") {
        requiresPasswordChange = true;
      } else {
        requiresPasswordChange =
          authVerify.user?.user_metadata?.requires_password_change === true ||
          Boolean(staff.requiresPasswordChange);
      }
    } else if (!hasSupabaseConfig) {
      // 2. Offline/local fallback ONLY when Supabase is not configured (no hardcoded admin123)
      const expectedPass = staff.password || "TemporaryDefaultPass#2026";
      if (inputPass === expectedPass) {
        isPasswordValid = true;
        requiresPasswordChange =
          inputPass === "TemporaryDefaultPass#2026" || Boolean(staff.requiresPasswordChange);
      }
    }

    // Super Admin exemption from forced password rotation
    if (staff.email.toLowerCase() === "vivek@searchmyvacation.com") {
      requiresPasswordChange = false;
    }

    if (!isPasswordValid) {
      return noStoreJson(
        { ok: false, message: "Incorrect password. Please check your credentials or reset via Single-Channel OTP." },
        { status: 401 }
      );
    }

    // Keep in-memory directory synchronized with current state
    if (AUTHORIZED_STAFF_ACCOUNTS[staff.email.toLowerCase()]) {
      AUTHORIZED_STAFF_ACCOUNTS[staff.email.toLowerCase()].requiresPasswordChange =
        requiresPasswordChange;
      AUTHORIZED_STAFF_ACCOUNTS[staff.email.toLowerCase()].password = inputPass;
      if (!requiresPasswordChange) {
        AUTHORIZED_STAFF_ACCOUNTS[staff.email.toLowerCase()].status = "Active";
      }
    }

    let sessionId: string | null = null;
    let deviceId: string | null = null;
    if (authVerify.accessToken && authVerify.user?.id) {
      sessionId = decodeVerifiedJwtSessionId(authVerify.accessToken);
      const reg = await registerStaffDeviceSession({
        userId: authVerify.user.id,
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
      requiresPasswordChange,
      accessToken: authVerify.accessToken || null,
      refreshToken: authVerify.refreshToken || null,
      expiresIn: authVerify.expiresIn || 3600,
      sessionId,
      deviceId,
      staff: {
        userId: authVerify.user?.id || null,
        fullName: staff.fullName,
        email: staff.email,
        role: staff.role,
        phoneE164: staff.phoneE164,
      },
    });

    // Always set HttpOnly JWT cookies (including when requiresPasswordChange === true)
    if (authVerify.accessToken && authVerify.refreshToken) {
      setStaffAuthCookies(response, {
        accessToken: authVerify.accessToken,
        refreshToken: authVerify.refreshToken,
        expiresIn: authVerify.expiresIn,
      });
    }

    return response;
  } catch (err: any) {
    console.error("Portal password login error:", err);
    return noStoreJson(
      { ok: false, message: "Authentication service error. Please try again." },
      { status: 500 }
    );
  }
}
