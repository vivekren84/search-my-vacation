import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail, normalizeMobileE164 } from "@/lib/customer-auth/service";
import {
  createCustomerAccountInSupabase,
  CUSTOMER_SESSION_COOKIE,
  lookupStaffCandidate,
  signCustomerSessionToken,
  verifyCustomerOtpInSupabase,
} from "@/lib/customer-auth/supabase-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { fullName, email, mobile, password, otpCode, skipOtpCheck } = body;

    if (!fullName || typeof fullName !== "string" || !fullName.trim()) {
      return NextResponse.json({ ok: false, message: "Full name is required." }, { status: 400 });
    }
    if (!email || typeof email !== "string" || !isValidEmail(email)) {
      return NextResponse.json({ ok: false, message: "A valid email address is required." }, { status: 400 });
    }
    const mobileE164 = typeof mobile === "string" ? normalizeMobileE164(mobile) : null;
    if (!mobileE164) {
      return NextResponse.json(
        { ok: false, message: "A valid mobile number with country code (e.g. +91 90000 00000) is mandatory." },
        { status: 400 }
      );
    }
    if (!password || typeof password !== "string" || password.length < 8) {
      return NextResponse.json(
        { ok: false, message: "Password must be at least 8 characters." },
        { status: 400 }
      );
    }

    const normalizedEmail = normalizeEmail(email);

    // BOUND-01: Staff accounts are invite-only; never allow public signup over a staff email/mobile
    const existingStaff =
      (await lookupStaffCandidate(normalizedEmail)) || (await lookupStaffCandidate(mobileE164));
    if (existingStaff) {
      return NextResponse.json(
        {
          ok: false,
          message: "This email or mobile belongs to an invited advisor account. Please use Sign In instead.",
        },
        { status: 409 }
      );
    }

    if (!skipOtpCheck) {
      if (!otpCode || typeof otpCode !== "string") {
        return NextResponse.json(
          { ok: false, message: "Please verify your mobile number or email with the 6-digit code." },
          { status: 400 }
        );
      }
      const otpValid =
        (await verifyCustomerOtpInSupabase({
          channel: "sms",
          target: mobileE164,
          purpose: "register",
          code: otpCode,
        })) ||
        (await verifyCustomerOtpInSupabase({
          channel: "email",
          target: normalizedEmail,
          purpose: "register",
          code: otpCode,
        }));

      if (!otpValid) {
        return NextResponse.json(
          { ok: false, message: "Invalid or expired verification code." },
          { status: 401 }
        );
      }
    }

    const created = await createCustomerAccountInSupabase({
      fullName: fullName.trim(),
      email: normalizedEmail,
      mobileE164,
      password,
    });

    if (!created.ok) {
      return NextResponse.json({ ok: false, message: created.message }, { status: created.status });
    }

    const token = signCustomerSessionToken({
      customerId: created.account.id,
      email: created.account.email,
      fullName: created.account.fullName,
    });

    const response = NextResponse.json({
      ok: true,
      kind: "customer",
      customer: created.account,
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
    console.error("Customer register error:", err);
    return NextResponse.json(
      { ok: false, message: "Unable to complete registration. Please try again." },
      { status: 500 }
    );
  }
}
