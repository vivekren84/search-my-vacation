import { NextResponse } from "next/server";
import { triggerGoogleReviewsSync } from "@/lib/testimonials/syncGoogleReviews";
import { verifyCronSecret } from "@/lib/portal/cron-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/sync-google-reviews
 * Triggered every 30 minutes by Vercel Cron to pull new Google Business
 * Profile reviews into `testimonials` and alert Super Admin via Resend.
 */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const result = await triggerGoogleReviewsSync();
  return NextResponse.json(result, {
    status: result.ok ? 200 : result.statusCode >= 400 ? result.statusCode : 502,
  });
}
