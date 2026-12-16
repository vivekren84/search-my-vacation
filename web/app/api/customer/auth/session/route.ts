import { NextResponse } from "next/server";
import {
  CUSTOMER_SESSION_COOKIE,
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";

export const runtime = "nodejs";

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: true, authenticated: false, customer: null, preferences: null });
  }

  const data = await getCustomerWithPreferencesById(session.customerId);
  if (!data) {
    return NextResponse.json({
      ok: true,
      authenticated: false,
      pendingMobileVerification: false,
      customer: null,
      preferences: null,
    });
  }

  const isMobileVerified = Boolean(data.account.mobileVerifiedAt || data.account.mobileE164);
  if (!isMobileVerified) {
    return NextResponse.json({
      ok: true,
      authenticated: false,
      pendingMobileVerification: true,
      customer: null,
      preferences: null,
    });
  }

  return NextResponse.json({
    ok: true,
    authenticated: true,
    pendingMobileVerification: false,
    customer: data.account,
    preferences: data.preferences,
  });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(CUSTOMER_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
