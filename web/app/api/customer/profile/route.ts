import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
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

  const body = (await request.json().catch(() => ({}))) as {
    fullName?: string;
    dateOfBirth?: string | null;
    gender?: string | null;
    cityOfResidence?: string | null;
    stateOfResidence?: string | null;
    preferredDepartureCity?: string | null;
    preferences?: Record<string, unknown>;
  };

  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
  };

  const nowIso = new Date().toISOString();
  const accountPatch: Record<string, unknown> = { updated_at: nowIso };
  const workspacePatch: Record<string, unknown> = { updated_at: nowIso };

  if (typeof body.fullName === "string" && body.fullName.trim()) {
    accountPatch.full_name = body.fullName.trim().slice(0, 100);
    workspacePatch.primary_name = body.fullName.trim().slice(0, 100);
  }
  if (body.dateOfBirth !== undefined) {
    const dob = typeof body.dateOfBirth === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dateOfBirth.trim())
      ? body.dateOfBirth.trim()
      : null;
    accountPatch.date_of_birth = dob;
    workspacePatch.date_of_birth = dob;
  }
  if (body.gender !== undefined) {
    const gender = typeof body.gender === "string" ? body.gender.trim().slice(0, 40) || null : null;
    accountPatch.gender = gender;
    workspacePatch.gender = gender;
  }
  if (body.cityOfResidence !== undefined) {
    const city = typeof body.cityOfResidence === "string" ? body.cityOfResidence.trim().slice(0, 80) || null : null;
    accountPatch.city_of_residence = city;
    workspacePatch.city_of_residence = city;
  }
  if (body.stateOfResidence !== undefined) {
    const state = typeof body.stateOfResidence === "string" ? body.stateOfResidence.trim().slice(0, 80) || null : null;
    accountPatch.state_of_residence = state;
    workspacePatch.state_of_residence = state;
  }
  if (body.preferredDepartureCity !== undefined) {
    const dep = typeof body.preferredDepartureCity === "string" ? body.preferredDepartureCity.trim().slice(0, 80) || null : null;
    accountPatch.preferred_departure_city = dep;
    workspacePatch.preferred_departure_city = dep;
  }

  await fetch(
    `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(session.customerId)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify(accountPatch),
    }
  );

  if (body.preferences && typeof body.preferences === "object") {
    const p = body.preferences;
    const stayCat = String(p.preferredStayCategory || "4-Star Premier");
    const dietary = String(p.dietaryNotes ?? "").slice(0, 400);
    const mobility = String(p.mobilityAccessibilityNotes ?? "").slice(0, 400);

    await fetch(`${config.projectUrl}/rest/v1/customer_family_preferences`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({
        customer_id: session.customerId,
        default_party_type: p.defaultPartyType || "Family",
        adults_count: Math.max(1, Number(p.adultsCount ?? 2)),
        children_count: Math.max(0, Number(p.childrenCount ?? 0)),
        seniors_count: Math.max(0, Number(p.seniorsCount ?? 0)),
        dietary_notes: dietary,
        mobility_accessibility_notes: mobility,
        comfort_tier: p.comfortTier || "Curated Comfort",
        preferred_stay_category: stayCat,
        pace_preference: p.pacePreference || "Balanced",
        consent_personalization: Boolean(p.consentPersonalization),
        updated_at: nowIso,
      }),
    });

    workspacePatch.preferred_stay_category = stayCat;
    workspacePatch.dietary_notes = dietary || null;
    workspacePatch.mobility_notes = mobility || null;
  }

  // Sync editable demographics & preferences to linked workspace_customers (never mutating email/mobile)
  const refreshed = await getCustomerWithPreferencesById(session.customerId);
  if (refreshed?.account) {
    const acct = refreshed.account;
    const orFilters = [`auth_user_id.eq.${encodeURIComponent(acct.id)}`];
    if (acct.mobileE164) orFilters.push(`primary_mobile.eq.${encodeURIComponent(acct.mobileE164)}`);
    if (acct.email) orFilters.push(`primary_email.eq.${encodeURIComponent(acct.email.toLowerCase())}`);

    const wcLookup = await fetch(
      `${config.projectUrl}/rest/v1/workspace_customers?or=(${orFilters.join(",")})&select=id&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    ).catch(() => null);
    const wcRows = wcLookup?.ok ? ((await wcLookup.json().catch(() => [])) as Array<{ id: string }>) : [];
    if (wcRows[0]?.id) {
      await fetch(
        `${config.projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(wcRows[0].id)}`,
        {
          method: "PATCH",
          headers,
          body: JSON.stringify(workspacePatch),
          signal: AbortSignal.timeout(4000),
        }
      ).catch(() => {});
    }
  }

  return NextResponse.json({ ok: true, ...refreshed });
}
