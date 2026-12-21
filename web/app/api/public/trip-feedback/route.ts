import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { siteContact } from "@/config/contact.config";
import { routePostTripRating } from "@/lib/portal/r172-variants-feedback";

export const runtime = "nodejs";

/**
 * NH-06: 1-tap Post-Trip Rating & Smart Review Routing
 * Ratings 4-5 -> Google Reviews
 * Ratings 1-3 -> Private Super Admin recovery task in CRM-17-09 (never pushed publicly)
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tripId = searchParams.get("tripId");
  const rating = Number(searchParams.get("rating") || 0);

  if (!tripId || Number.isNaN(rating) || rating < 1 || rating > 5) {
    return new NextResponse("Invalid feedback link.", { status: 400 });
  }

  const routingTarget = routePostTripRating(rating);
  const config = getSupabaseAdminConfig();

  if (config) {
    const headers = {
      apikey: config.secretKey,
      Authorization: `Bearer ${config.secretKey}`,
      "Content-Type": "application/json",
    };
    const nowIso = new Date().toISOString();

    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        feedback_rating: rating,
        feedback_submitted_at: nowIso,
      }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});

    await fetch(`${config.projectUrl}/rest/v1/workspace_feedback_logs`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        trip_id: tripId,
        rating,
        routing_target: routingTarget,
      }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});

    if (routingTarget === "private_recovery_task") {
      await fetch(`${config.projectUrl}/rest/v1/workspace_trip_events`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          trip_id: tripId,
          actor_name: "Client Feedback",
          event_type: "POST_TRIP_LOW_RATING_RECOVERY",
          new_state: { rating, routing_target: routingTarget },
          comment: `Private Recovery Needed: Client submitted ${rating}/5 post-trip rating. Follow up privately.`,
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }
  }

  if (routingTarget === "google_reviews") {
    return NextResponse.redirect(siteContact.googleReviewsUrl);
  }

  return new NextResponse(
    `<!doctype html>
<html><head><title>Thank You — Search My Vacation</title>
<style>body{font-family:Georgia,serif;background:#FAF7F1;color:#231F1D;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;}
.card{max-width:480px;background:#fff;border:1px solid #EADFD2;border-radius:16px;padding:32px;text-align:center;}
h1{color:#F36523;margin-top:0;}</style></head>
<body><div class="card">
  <h1>Thank You for Your Honest Feedback</h1>
  <p>We take every journey personally. Our founder &amp; senior concierge team has been notified and will reach out to you privately.</p>
</div></body></html>`,
    { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
