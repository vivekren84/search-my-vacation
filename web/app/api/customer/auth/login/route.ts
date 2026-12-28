import { NextResponse } from "next/server";
import { getSupabaseAdminConfig, verifySupabaseUserPassword } from "@/lib/supabase/admin";
import {
  CUSTOMER_SESSION_COOKIE,
  getCustomerAccountByEmailOrMobile,
  lookupStaffCandidate,
  signCustomerSessionToken,
  verifyCustomerPasswordInSupabase,
} from "@/lib/customer-auth/supabase-server";
import { setStaffAuthCookies } from "@/lib/portal/staff-session";
import { decodeVerifiedJwtSessionId, registerStaffDeviceSession } from "@/lib/portal/staff-devices";
import { noStoreJson } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { identifier, password } = body;

    if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
      return NextResponse.json(
        { ok: false, message: "Please enter your email or registered mobile number." },
        { status: 400 }
      );
    }
    if (!password || typeof password !== "string" || !password.trim()) {
      return NextResponse.json({ ok: false, message: "Please enter your password." }, { status: 400 });
    }

    const inputPass = password.trim();

    // 1. Check invited Staff directory first (existing & newly invited staff)
    const staff = await lookupStaffCandidate(identifier);
    if (staff) {
      if (staff.status === "Inactive" || staff.deactivatedAt) {
        return NextResponse.json(
          { ok: false, message: "Account has been deactivated. Please contact your Super Administrator." },
          { status: 403 }
        );
      }

      const hasSupabaseConfig = Boolean(getSupabaseAdminConfig());
      const authVerify = await verifySupabaseUserPassword(staff.email, inputPass);
      let isPasswordValid = authVerify.success;
      let requiresPasswordChange =
        inputPass === "TemporaryDefaultPass#2026" ||
        authVerify.user?.user_metadata?.requires_password_change === true ||
        Boolean(staff.requiresPasswordChange);

      if (!isPasswordValid && !hasSupabaseConfig) {
        if (inputPass === "TemporaryDefaultPass#2026") {
          isPasswordValid = true;
        }
      }

      if (staff.email.toLowerCase() === "vivek@searchmyvacation.com") {
        requiresPasswordChange = false;
      }

      if (!isPasswordValid) {
        return NextResponse.json(
          { ok: false, message: "Incorrect password. Please check your credentials or reset via OTP." },
          { status: 401 }
        );
      }

      let sessionId: string | null = null;
      let deviceId: string | null = null;
      if (authVerify.accessToken && authVerify.user?.id) {
        sessionId = decodeVerifiedJwtSessionId(authVerify.accessToken);
        const reg = await registerStaffDeviceSession({
          userId: authVerify.user.id,
          sessionId,
          fallbackPlatform: "web",
        });
        deviceId = reg.deviceId || null;
      }

      const response = noStoreJson({
        ok: true,
        kind: "staff",
        redirectTo: "/portal/dashboard",
        requiresPasswordChange,
        accessToken: authVerify.accessToken || null,
        refreshToken: authVerify.refreshToken || null,
        expiresIn: authVerify.expiresIn || 3600,
        sessionId,
        deviceId,
        staff: {
          userId: staff.userId,
          fullName: staff.fullName,
          email: staff.email,
          role: staff.role,
          phoneE164: staff.phoneE164,
        },
      });
      if (authVerify.accessToken && authVerify.refreshToken) {
        setStaffAuthCookies(response, {
          accessToken: authVerify.accessToken,
          refreshToken: authVerify.refreshToken,
          expiresIn: authVerify.expiresIn,
        });
      }
      return response;
    }

    // 2. Check Customer accounts
    const customer = await getCustomerAccountByEmailOrMobile(identifier);
    if (!customer) {
      return NextResponse.json(
        {
          ok: false,
          code: "ACCOUNT_NOT_FOUND",
          message: "No account found for this email or mobile. Please create a free traveller account.",
        },
        { status: 404 }
      );
    }

    const validCustomerPassword = await verifyCustomerPasswordInSupabase(customer.email, inputPass);
    if (!validCustomerPassword) {
      return NextResponse.json(
        { ok: false, message: "Incorrect password. Please check your credentials or use OTP sign-in." },
        { status: 401 }
      );
    }

    const token = signCustomerSessionToken({
      customerId: customer.id,
      email: customer.email,
      fullName: customer.fullName,
    });

    const response = NextResponse.json({
      ok: true,
      kind: "customer",
      redirectTo: "/",
      needsMobileVerification: !customer.mobileE164 || !customer.profileCompleted,
      customer,
    });
    response.cookies.set(CUSTOMER_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
    });
    return response;
  } catch (err) {
    console.error("Unified auth login error:", err);
    return NextResponse.json(
      { ok: false, message: "Authentication service error. Please try again." },
      { status: 500 }
    );
  }
}
