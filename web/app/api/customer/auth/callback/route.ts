import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { resolveOAuthRoleRouting } from "@/lib/customer-auth/service";
import {
  CUSTOMER_SESSION_COOKIE,
  getCustomerAccountByEmailOrMobile,
  lookupStaffCandidate,
  signCustomerSessionToken,
  upsertGoogleCustomerAccount,
} from "@/lib/customer-auth/supabase-server";

import { setStaffAuthCookies } from "@/lib/portal/staff-session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { accessToken, refreshToken } = (await request.json()) as {
      accessToken?: string;
      refreshToken?: string;
    };
    if (!accessToken) {
      return NextResponse.json({ ok: false, message: "Missing OAuth access token." }, { status: 400 });
    }

    const config = getSupabaseAdminConfig();
    if (!config) {
      return NextResponse.json({ ok: false, message: "Supabase is not configured." }, { status: 500 });
    }

    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || config.secretKey;
    const userRes = await fetch(`${config.projectUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(6000),
    });

    if (!userRes.ok) {
      return NextResponse.json({ ok: false, message: "Invalid Google OAuth session." }, { status: 401 });
    }

    const authUser = (await userRes.json()) as {
      id: string;
      email?: string;
      user_metadata?: { full_name?: string; name?: string };
    };

    if (!authUser.email) {
      return NextResponse.json({ ok: false, message: "Google account did not return an email." }, { status: 400 });
    }

    const staffCandidate = await lookupStaffCandidate(authUser.email);
    const existingCustomer = staffCandidate ? null : await getCustomerAccountByEmailOrMobile(authUser.email);

    const routing = resolveOAuthRoleRouting({
      email: authUser.email,
      staffCandidate,
      customerCandidate: existingCustomer,
    });

    if (routing.kind === "inactive_staff") {
      return NextResponse.json(
        { ok: false, message: "Account has been deactivated. Please contact your Super Administrator." },
        { status: 403 }
      );
    }

    if (routing.kind === "staff" && routing.staff) {
      if (!refreshToken) {
        return NextResponse.json(
          { ok: false, message: "Missing OAuth refresh token for staff session." },
          { status: 400 }
        );
      }
      const response = NextResponse.json({
        ok: true,
        kind: "staff",
        redirectTo: "/portal/dashboard",
        accessToken,
        refreshToken,
        staff: routing.staff,
      });
      setStaffAuthCookies(response, {
        accessToken,
        refreshToken,
        expiresIn: 3600,
      });
      return response;
    }

    const fullName =
      authUser.user_metadata?.full_name || authUser.user_metadata?.name || authUser.email.split("@")[0];
    const customer =
      existingCustomer ||
      (await upsertGoogleCustomerAccount({
        authUserId: authUser.id,
        email: authUser.email,
        fullName,
      }));

    if (!customer) {
      return NextResponse.json({ ok: false, message: "Unable to create customer profile." }, { status: 500 });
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
    console.error("Google OAuth callback error:", err);
    return NextResponse.json({ ok: false, message: "Google sign-in failed." }, { status: 500 });
  }
}
