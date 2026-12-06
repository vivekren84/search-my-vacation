import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { RAAHI_GUEST_FREE_RUN_LIMIT, type RaahiMoodId } from "@/config/raahi.config";
import {
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";
import { runRaahiTripFit } from "@/lib/raahi/engine";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";

export const runtime = "nodejs";

const GUEST_RUN_COOKIE = "smv_raahi_guest_runs";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      moods?: RaahiMoodId[];
      departureCity?: string;
      travelMonth?: string;
      nights?: number;
      adults?: number;
      children?: number;
      seniors?: number;
      scopeFilter?: "All" | "Domestic" | "International";
    };

    const session = await getAuthenticatedCustomerFromCookies();
    const cookieStore = await cookies();
    let guestRuns = Number(cookieStore.get(GUEST_RUN_COOKIE)?.value || "0");
    if (!Number.isFinite(guestRuns) || guestRuns < 0) guestRuns = 0;

    if (!session && guestRuns >= RAAHI_GUEST_FREE_RUN_LIMIT) {
      return NextResponse.json(
        {
          ok: false,
          requiresAuth: true,
          guestRunsUsed: guestRuns,
          guestRunsLimit: RAAHI_GUEST_FREE_RUN_LIMIT,
          message: `You've used your ${RAAHI_GUEST_FREE_RUN_LIMIT} free guest TripFit™ runs. Sign in or create a free account for unlimited planning.`,
        },
        { status: 403 }
      );
    }

    // AI-04: Read consented preference signals when signed in & opted in
    let consentedSignals:
      | { preferredMoods?: RaahiMoodId[]; preferredDestinations?: string[] }
      | undefined;

    if (session) {
      const profile = await getCustomerWithPreferencesById(session.customerId);
      const config = getSupabaseAdminConfig();
      if (profile?.preferences.consentPersonalization && config) {
        try {
          const sigRes = await fetch(
            `${config.projectUrl}/rest/v1/raahi_preference_signals?customer_id=eq.${encodeURIComponent(
              session.customerId
            )}&limit=1`,
            {
              method: "GET",
              headers: {
                apikey: config.secretKey,
                Authorization: `Bearer ${config.secretKey}`,
              },
              signal: AbortSignal.timeout(4000),
            }
          );
          if (sigRes.ok) {
            const rows = (await sigRes.json()) as Array<Record<string, unknown>>;
            if (rows.length > 0) {
              consentedSignals = {
                preferredMoods: Array.isArray(rows[0].preferred_moods)
                  ? (rows[0].preferred_moods as RaahiMoodId[])
                  : [],
                preferredDestinations: Array.isArray(rows[0].preferred_destinations)
                  ? (rows[0].preferred_destinations as string[])
                  : [],
              };
            }
          }
        } catch {}
      }
    }

    const results = runRaahiTripFit(
      {
        moods: Array.isArray(body.moods) ? body.moods : ["relax"],
        departureCity: body.departureCity || "Chennai",
        travelMonth: body.travelMonth || "December",
        nights: Math.max(1, Math.min(21, Number(body.nights ?? 5))),
        adults: Math.max(1, Number(body.adults ?? 2)),
        children: Math.max(0, Number(body.children ?? 0)),
        seniors: Math.max(0, Number(body.seniors ?? 0)),
        scopeFilter: body.scopeFilter || "All",
        consentedSignals,
      },
      6
    );

    const nextGuestRuns = session ? guestRuns : guestRuns + 1;
    const response = NextResponse.json({
      ok: true,
      authenticated: Boolean(session),
      guestRunsUsed: session ? 0 : nextGuestRuns,
      guestRunsRemaining: session ? null : Math.max(0, RAAHI_GUEST_FREE_RUN_LIMIT - nextGuestRuns),
      results,
    });

    if (!session) {
      response.cookies.set(GUEST_RUN_COOKIE, String(nextGuestRuns), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 30 * 24 * 60 * 60,
      });
    }

    return response;
  } catch (err) {
    console.error("Raahi TripFit error:", err);
    return NextResponse.json({ ok: false, message: "Unable to run TripFit™." }, { status: 500 });
  }
}
