import { NextResponse } from "next/server";
import { normalizeMobileE164 } from "@/lib/customer-auth/service";
import {
  CUSTOMER_SESSION_COOKIE,
  getAuthenticatedCustomerFromCookies,
  getCustomerAccountByEmailOrMobile,
  lookupStaffCandidate,
  signCustomerSessionToken,
  updateCustomerPasswordInSupabase,
  verifyCustomerOtpInSupabase,
} from "@/lib/customer-auth/supabase-server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import type { CustomerOtpChannel, CustomerOtpPurpose } from "@/lib/customer-auth/types";

export const runtime = "nodejs";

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
      const valid = await verifyCustomerOtpInSupabase({
        channel: actualChannel,
        target,
        purpose: resolvedPurpose,
        code,
      });
      if (!valid) {
        return NextResponse.json({ ok: false, message: "Invalid or expired verification code." }, { status: 401 });
      }

      if (resolvedPurpose === "forgot_password") {
        if (!newPassword || newPassword.length < 8) {
          return NextResponse.json(
            { ok: false, message: "New password must be at least 8 characters." },
            { status: 400 }
          );
        }
        const updated = await updateCustomerPasswordInSupabase(staff.userId, newPassword);
        if (!updated) {
          return NextResponse.json({ ok: false, message: "Failed to update password." }, { status: 500 });
        }
        return NextResponse.json({ ok: true, kind: "staff", message: "Password updated successfully." });
      }

      return NextResponse.json({
        ok: true,
        kind: "staff",
        redirectTo: "/portal/dashboard",
        staff: {
          fullName: staff.fullName,
          email: staff.email,
          role: staff.role,
          phoneE164: staff.phoneE164,
        },
      });
    }

    const customer = await getCustomerAccountByEmailOrMobile(identifier);
    if (!customer) {
      return NextResponse.json({ ok: false, message: "Account not found." }, { status: 404 });
    }

    const target =
      resolvedChannel === "sms" && customer.mobileE164 ? customer.mobileE164 : customer.email;
    const actualChannel: CustomerOtpChannel =
      resolvedChannel === "sms" && customer.mobileE164 ? "sms" : "email";

    const valid = await verifyCustomerOtpInSupabase({
      channel: actualChannel,
      target,
      purpose: resolvedPurpose,
      code,
    });
    if (!valid) {
      return NextResponse.json({ ok: false, message: "Invalid or expired verification code." }, { status: 401 });
    }

    if (resolvedPurpose === "forgot_password") {
      if (!newPassword || newPassword.length < 8) {
        return NextResponse.json(
          { ok: false, message: "New password must be at least 8 characters." },
          { status: 400 }
        );
      }
      const updated = await updateCustomerPasswordInSupabase(customer.id, newPassword);
      if (!updated) {
        return NextResponse.json({ ok: false, message: "Failed to update password." }, { status: 500 });
      }
      return NextResponse.json({ ok: true, kind: "customer", message: "Password updated. You can now sign in." });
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
