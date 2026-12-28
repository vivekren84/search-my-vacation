import { NextResponse } from "next/server";
import { normalizeMobileE164 } from "@/lib/customer-auth/service";
import {
  consumeCustomerOtpInSupabase,
  CUSTOMER_SESSION_COOKIE,
  getAuthenticatedCustomerFromCookies,
  getCustomerAccountByEmailOrMobile,
  lookupStaffCandidate,
  signCustomerSessionToken,
  updateAuthUserPasswordWithReason,
  verifyCustomerOtpInSupabase,
} from "@/lib/customer-auth/supabase-server";
import { getSupabaseAdminConfig, mintSupabaseStaffSessionByEmail } from "@/lib/supabase/admin";
import { setStaffAuthCookies } from "@/lib/portal/staff-session";
import { decodeVerifiedJwtSessionId, registerStaffDeviceSession } from "@/lib/portal/staff-devices";
import { noStoreJson } from "@/lib/portal/trip-helpers";
import type { MobileDeviceMetadata } from "@/shared/constants";
import type { CustomerOtpChannel, CustomerOtpPurpose } from "@/lib/customer-auth/types";

export const runtime = "nodejs";

async function handleForgotPasswordReset(params: {
  channel: CustomerOtpChannel;
  target: string;
  code: string;
  newPassword?: string;
  userId?: string | null;
  email: string;
  isStaff: boolean;
}) {
  const pwd = typeof params.newPassword === "string" ? params.newPassword : "";
  if (!pwd || pwd.length < 8) {
    return NextResponse.json(
      { ok: false, message: "New password must be at least 8 characters." },
      { status: 400 }
    );
  }
  if (!pwd.trim()) {
    return NextResponse.json(
      { ok: false, message: "New password cannot be only spaces." },
      { status: 400 }
    );
  }
  if (pwd.length > 72) {
    return NextResponse.json(
      { ok: false, message: "New password must be 72 characters or fewer." },
      { status: 400 }
    );
  }

  // Verify OTP without consuming it yet so a password rejection keeps the OTP valid for its full 10-minute window
  const valid = await verifyCustomerOtpInSupabase({
    channel: params.channel,
    target: params.target,
    purpose: "forgot_password",
    code: params.code,
    consume: false,
  });
  if (!valid) {
    return NextResponse.json({ ok: false, message: "Invalid or expired verification code." }, { status: 401 });
  }

  const updateResult = await updateAuthUserPasswordWithReason({
    userId: params.userId,
    email: params.email,
    newPassword: pwd,
    isStaff: params.isStaff,
  });

  if (!updateResult.ok) {
    return NextResponse.json(
      { ok: false, message: updateResult.message || "Failed to update password." },
      { status: updateResult.status || 400 }
    );
  }

  await consumeCustomerOtpInSupabase({
    channel: params.channel,
    target: params.target,
    purpose: "forgot_password",
    code: params.code,
  });

  return NextResponse.json({
    ok: true,
    kind: params.isStaff ? "staff" : "customer",
    message: params.isStaff ? "Password updated successfully." : "Password updated. You can now sign in.",
  });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { identifier, channel, purpose, code, newPassword } = body as {
      identifier?: string;
      channel?: CustomerOtpChannel;
      purpose?: CustomerOtpPurpose;
      code?: string;
      newPassword?: string;
    };

    if (!identifier || !code) {
      return NextResponse.json(
        { ok: false, message: "Identifier and verification code are required." },
        { status: 400 }
      );
    }

    const resolvedPurpose: CustomerOtpPurpose = purpose || "login";
    const resolvedChannel: CustomerOtpChannel = channel === "sms" ? "sms" : "email";

    if (resolvedPurpose === "complete_mobile") {
      const session = await getAuthenticatedCustomerFromCookies();
      if (!session) {
        return NextResponse.json({ ok: false, message: "Please sign in first." }, { status: 401 });
      }
      const mobileE164 = normalizeMobileE164(identifier);
      if (!mobileE164) {
        return NextResponse.json({ ok: false, message: "Invalid E.164 mobile number." }, { status: 400 });
      }
      const valid = await verifyCustomerOtpInSupabase({
        channel: "sms",
        target: mobileE164,
        purpose: "complete_mobile",
        code,
      });
      if (!valid) {
        return NextResponse.json({ ok: false, message: "Invalid or expired verification code." }, { status: 401 });
      }

      const config = getSupabaseAdminConfig();
      if (!config) {
        return NextResponse.json({ ok: false, message: "Database not configured." }, { status: 500 });
      }

      const patchRes = await fetch(
        `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(session.customerId)}`,
        {
          method: "PATCH",
          headers: {
            apikey: config.secretKey,
            Authorization: `Bearer ${config.secretKey}`,
            "Content-Type": "application/json",
            Prefer: "return=representation",
          },
          body: JSON.stringify({
            mobile_e164: mobileE164,
            mobile_verified_at: new Date().toISOString(),
            profile_completed: true,
            updated_at: new Date().toISOString(),
          }),
        }
      );

      if (!patchRes.ok) {
        return NextResponse.json(
          { ok: false, message: "This mobile number is already linked to another account." },
          { status: 409 }
        );
      }

      const updatedRows = (await patchRes.json().catch(() => [])) as Array<{
        full_name?: string;
        email?: string;
        auth_provider?: string;
      }>;
      const updatedAcct = updatedRows[0];
      if (updatedAcct?.email) {
        const { syncCustomerAccountToWorkspaceMaster } = await import("@/lib/customer-auth/supabase-server");
        await syncCustomerAccountToWorkspaceMaster({
          accountId: session.customerId,
          fullName: updatedAcct.full_name || "",
          email: updatedAcct.email,
          mobileE164,
          authProvider: updatedAcct.auth_provider || "google",
        });
      }

      return NextResponse.json({ ok: true, mobileE164, profileCompleted: true });
    }

    // Check staff vs customer for login / forgot_password
    const staff = await lookupStaffCandidate(identifier);
    if (staff) {
      if (staff.status === "Inactive" || staff.deactivatedAt) {
        return NextResponse.json({ ok: false, message: "Account has been deactivated." }, { status: 403 });
      }
      const target = resolvedChannel === "sms" && staff.phoneE164 ? staff.phoneE164 : staff.email;
      const actualChannel: CustomerOtpChannel = resolvedChannel === "sms" && staff.phoneE164 ? "sms" : "email";

      if (resolvedPurpose === "forgot_password") {
        return handleForgotPasswordReset({
          channel: actualChannel,
          target,
          code,
          newPassword,
          userId: staff.userId,
          email: staff.email,
          isStaff: true,
        });
      }

      const valid = await verifyCustomerOtpInSupabase({
        channel: actualChannel,
        target,
        purpose: resolvedPurpose,
        code,
      });
      if (!valid) {
        return NextResponse.json({ ok: false, message: "Invalid or expired verification code." }, { status: 401 });
      }

      const minted = await mintSupabaseStaffSessionByEmail(staff.email);
      if (!minted.success || !minted.accessToken || !minted.refreshToken) {
        return NextResponse.json(
          { ok: false, message: minted.error || "Unable to establish verified staff session." },
          { status: 403 }
        );
      }

      const sessionId = decodeVerifiedJwtSessionId(minted.accessToken);
      let deviceId: string | null = null;
      const deviceMeta = (body as { device?: Partial<MobileDeviceMetadata> }).device;
      if (minted.user?.id) {
        const reg = await registerStaffDeviceSession({
          userId: minted.user.id,
          sessionId,
          device: deviceMeta,
          fallbackPlatform:
            deviceMeta?.platform === "android" || deviceMeta?.platform === "ios" ? deviceMeta.platform : "web",
        });
        if (!reg.ok) {
          return noStoreJson({ ok: false, message: reg.error || "Device registration failed." }, { status: 400 });
        }
        deviceId = reg.deviceId || null;
      }

      const response = noStoreJson({
        ok: true,
        kind: "staff",
        redirectTo: "/portal/dashboard",
        accessToken: minted.accessToken,
        refreshToken: minted.refreshToken,
        expiresIn: minted.expiresIn || 3600,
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
      setStaffAuthCookies(response, {
        accessToken: minted.accessToken,
        refreshToken: minted.refreshToken,
        expiresIn: minted.expiresIn,
      });
      return response;
    }

    const customer = await getCustomerAccountByEmailOrMobile(identifier);
    if (!customer) {
      return NextResponse.json({ ok: false, message: "Account not found." }, { status: 404 });
    }

    const target =
      resolvedChannel === "sms" && customer.mobileE164 ? customer.mobileE164 : customer.email;
    const actualChannel: CustomerOtpChannel =
      resolvedChannel === "sms" && customer.mobileE164 ? "sms" : "email";

    if (resolvedPurpose === "forgot_password") {
      return handleForgotPasswordReset({
        channel: actualChannel,
        target,
        code,
        newPassword,
        userId: customer.id,
        email: customer.email,
        isStaff: false,
      });
    }

    const valid = await verifyCustomerOtpInSupabase({
      channel: actualChannel,
      target,
      purpose: resolvedPurpose,
      code,
    });
    if (!valid) {
      return NextResponse.json({ ok: false, message: "Invalid or expired verification code." }, { status: 401 });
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
    console.error("Customer OTP verify error:", err);
    return NextResponse.json({ ok: false, message: "Verification failed." }, { status: 500 });
  }
}
