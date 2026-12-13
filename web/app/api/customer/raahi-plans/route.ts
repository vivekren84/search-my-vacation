import { NextResponse } from "next/server";
import {
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: true, plans: [] });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/raahi_saved_plans?customer_id=eq.${encodeURIComponent(
      session.customerId
    )}&order=created_at.desc&limit=25`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const plans = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, plans });
}

export async function POST(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Please sign in to save your plan." }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    title?: string;
    moods?: string[];
    departureCity?: string;
    travelMonth?: string;
    nights?: number;
    selectedMemberIds?: string[];
    rankedResults?: unknown[];
    selectedDestinationSlug?: string;
    designerReviewNotes?: string;
  };

  const insertRes = await fetch(`${config.projectUrl}/rest/v1/raahi_saved_plans`, {
    method: "POST",
    headers: headers(config.secretKey, "return=representation"),
    body: JSON.stringify({
      customer_id: session.customerId,
      title: (body.title || `${body.travelMonth || "Upcoming"} TripFit™ Plan`).trim(),
      moods: Array.isArray(body.moods) ? body.moods : [],
      departure_city: body.departureCity || "Chennai",
      travel_month: body.travelMonth || "December",
      nights: Math.max(1, Number(body.nights ?? 5)),
      selected_member_ids: Array.isArray(body.selectedMemberIds) ? body.selectedMemberIds : [],
      ranked_results: Array.isArray(body.rankedResults) ? body.rankedResults : [],
      selected_destination_slug: body.selectedDestinationSlug || null,
      designer_review_notes: (body.designerReviewNotes || "").trim(),
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (!insertRes.ok) {
    return NextResponse.json({ ok: false, message: "Unable to save Raahi plan." }, { status: 500 });
  }
  const created = (await insertRes.json()) as Record<string, unknown>[];

  // AI-04: Update preference signals ONLY if customer opted in
  const profile = await getCustomerWithPreferencesById(session.customerId);
  const { enqueueInboundEnquiry } = await import("@/lib/portal/inbound-enquiries");
  await enqueueInboundEnquiry({
    source: "raahi_explorer",
    sourceRefId: typeof created[0]?.id === "string" ? created[0].id : null,
    customerAccountId: session.customerId,
    travellerName: profile?.account.fullName || session.email.split("@")[0] || "Raahi Traveller",
    mobileE164: profile?.account.mobileE164 || null,
    email: profile?.account.email || session.email,
    destinationSummary: body.selectedDestinationSlug || body.title || "Raahi Curated Plan",
    travelMonth: body.travelMonth || null,
    stayCategory: profile?.preferences.preferredStayCategory || null,
    adultsCount: profile?.preferences.adultsCount ?? 2,
    childrenCount: profile?.preferences.childrenCount ?? 0,
    moodSignals: Array.isArray(body.moods) ? body.moods : [],
    payload: {
      departureCity: body.departureCity || "Chennai",
      nights: Math.max(1, Number(body.nights ?? 5)),
      designerReviewNotes: (body.designerReviewNotes || "").trim(),
    },
  });
  if (profile?.preferences.consentPersonalization) {
    await fetch(`${config.projectUrl}/rest/v1/raahi_preference_signals`, {
      method: "POST",
      headers: headers(config.secretKey, "resolution=merge-duplicates"),
      body: JSON.stringify({
        customer_id: session.customerId,
        preferred_moods: Array.isArray(body.moods) ? body.moods : [],
        preferred_destinations: body.selectedDestinationSlug ? [body.selectedDestinationSlug] : [],
        preferred_pace: profile.preferences.pacePreference,
        updated_at: new Date().toISOString(),
      }),
    }).catch(() => {});
  }

  return NextResponse.json({ ok: true, plan: created[0] });
}

export async function DELETE(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) return NextResponse.json({ ok: false, message: "Missing id" }, { status: 400 });

  await fetch(
    `${config.projectUrl}/rest/v1/raahi_saved_plans?id=eq.${encodeURIComponent(
      id
    )}&customer_id=eq.${encodeURIComponent(session.customerId)}`,
    { method: "DELETE", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );

  return NextResponse.json({ ok: true });
}
