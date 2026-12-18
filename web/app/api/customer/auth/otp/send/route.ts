import { NextResponse } from "next/server";
import { isValidEmail, normalizeEmail, normalizeMobileE164 } from "@/lib/customer-auth/service";
import {
  dispatchCustomerOtp,
  getCustomerAccountByEmailOrMobile,
  lookupStaffCandidate,
} from "@/lib/customer-auth/supabase-server";
import type { CustomerOtpChannel, CustomerOtpPurpose } from "@/lib/customer-auth/types";

export const runtime = "nodejs";

const otpPrecheckHits = new Map<string, { count: number; resetAt: number }>();

function checkOtpRateLimit(key: string, maxRequests = 8, windowMs = 10 * 60_000): boolean {
  const now = Date.now();
  const entry = otpPrecheckHits.get(key);
  if (!entry || entry.resetAt <= now) {
    otpPrecheckHits.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { identifier, channel, purpose } = body as {
      identifier?: string;
      channel?: CustomerOtpChannel;
      purpose?: CustomerOtpPurpose;
    };

    if (!identifier || typeof identifier !== "string" || !identifier.trim()) {
      return NextResponse.json(
        { ok: false, message: "Please enter a valid email or mobile number." },
        { status: 400 }
      );
    }

    const resolvedPurpose: CustomerOtpPurpose = purpose || "login";
    const resolvedChannel: CustomerOtpChannel = channel === "sms" ? "sms" : "email";

    if (resolvedPurpose === "login" || resolvedPurpose === "forgot_password") {
      // Check if it's an active staff member first (unified login)
      const staff = await lookupStaffCandidate(identifier);
      if (staff) {
        if (staff.status === "Inactive" || staff.deactivatedAt) {
          return NextResponse.json(
            { ok: false, message: "Account has been deactivated. Please contact your Super Administrator." },
            { status: 403 }
          );
        }
        // Forward to portal OTP dispatch logic via internal target
        const target = resolvedChannel === "sms" && staff.phoneE164 ? staff.phoneE164 : staff.email;
        const result = await dispatchCustomerOtp({
          channel: resolvedChannel === "sms" && staff.phoneE164 ? "sms" : "email",
          target,
          purpose: resolvedPurpose,
        });
        return NextResponse.json({
          ok: result.ok,
          message: result.ok
            ? `Verification code sent to your registered ${resolvedChannel === "sms" ? "mobile" : "email"}.`
            : result.message,
          accountKind: "staff",
        });
      }

      const customer = await getCustomerAccountByEmailOrMobile(identifier);
      if (!customer) {
        return NextResponse.json(
          { ok: false, message: "No account found for this email or mobile. Please sign up first." },
          { status: 404 }
        );
      }

      const target =
        resolvedChannel === "sms" && customer.mobileE164 ? customer.mobileE164 : customer.email;
      const actualChannel: CustomerOtpChannel =
        resolvedChannel === "sms" && customer.mobileE164 ? "sms" : "email";

      const result = await dispatchCustomerOtp({
        channel: actualChannel,
        target,
        purpose: resolvedPurpose,
      });
      return NextResponse.json({
        ok: result.ok,
        message: result.previewOtp
          ? result.message
          : result.ok
            ? `Verification code sent via ${actualChannel === "sms" ? "SMS" : "email"}.`
            : result.message,
        ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
        accountKind: "customer",
      });
    }

    // register or complete_mobile
    const target =
      resolvedChannel === "email"
        ? isValidEmail(identifier)
          ? normalizeEmail(identifier)
          : null
        : normalizeMobileE164(identifier);

    if (!target) {
      return NextResponse.json(
        {
          ok: false,
          message:
            resolvedChannel === "email"
              ? "Please enter a valid email address."
              : "Please enter a valid mobile number with country code (e.g. +91 90000 00000).",
        },
        { status: 400 }
      );
    }

    // R1712-03: Rate-limit signup OTP requests & block if a self-registered portal login already exists
    const clientIp = (request.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
    if (!checkOtpRateLimit(`${clientIp}:${target}`)) {
      return NextResponse.json(
        { ok: false, message: "Too many verification attempts. Please wait a few minutes before trying again." },
        { status: 429 }
      );
    }

    const existingStaff = await lookupStaffCandidate(target);
    if (existingStaff) {
      return NextResponse.json(
        {
          ok: false,
          existingAccount: true,
          message: "An advisor account already exists with this identifier — please Sign In.",
        },
        { status: 409 }
      );
    }

    const existingCustomer = await getCustomerAccountByEmailOrMobile(target);
    if (existingCustomer) {
      return NextResponse.json(
        {
          ok: false,
          existingAccount: true,
          message:
            resolvedChannel === "sms"
              ? "An account already exists with this mobile number — please Sign In."
              : "An account already exists with this email address — please Sign In.",
        },
        { status: 409 }
      );
    }

    const result = await dispatchCustomerOtp({
      channel: resolvedChannel,
      target,
      purpose: resolvedPurpose,
    });
    return NextResponse.json({
      ok: result.ok,
      message: result.message,
      ...(result.previewOtp ? { previewOtp: result.previewOtp } : {}),
    });
  } catch (err) {
    console.error("Customer OTP send error:", err);
    return NextResponse.json({ ok: false, message: "Unable to send verification code." }, { status: 500 });
  }
}
