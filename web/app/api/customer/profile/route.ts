import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  CUSTOMER_SESSION_COOKIE,
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";

export const runtime = "nodejs";

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const data = await getCustomerWithPreferencesById(session.customerId);
  if (!data) {
    return NextResponse.json({ ok: false, message: "Profile not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true, ...data });
}

export async function PATCH(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = await request.json();
  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
  };

  if (typeof body.fullName === "string" && body.fullName.trim()) {
    await fetch(
      `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(session.customerId)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ full_name: body.fullName.trim(), updated_at: new Date().toISOString() }),
      }
    );
  }

  if (body.preferences && typeof body.preferences === "object") {
    const p = body.preferences;
    await fetch(`${config.projectUrl}/rest/v1/customer_family_preferences`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({
        customer_id: session.customerId,
        default_party_type: p.defaultPartyType || "Family",
        adults_count: Math.max(1, Number(p.adultsCount ?? 2)),
        children_count: Math.max(0, Number(p.childrenCount ?? 0)),
        seniors_count: Math.max(0, Number(p.seniorsCount ?? 0)),
        dietary_notes: String(p.dietaryNotes ?? ""),
        mobility_accessibility_notes: String(p.mobilityAccessibilityNotes ?? ""),
        comfort_tier: p.comfortTier || "Curated Comfort",
        pace_preference: p.pacePreference || "Balanced",
        consent_personalization: Boolean(p.consentPersonalization),
        updated_at: new Date().toISOString(),
      }),
    });
  }

  const refreshed = await getCustomerWithPreferencesById(session.customerId);
  return NextResponse.json({ ok: true, ...refreshed });
}

export async function DELETE() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
  };

  await fetch(`${config.projectUrl}/auth/v1/admin/users/${encodeURIComponent(session.customerId)}`, {
    method: "DELETE",
    headers,
  });

  const response = NextResponse.json({ ok: true, message: "Account deleted." });
  response.cookies.set(CUSTOMER_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return response;
}
