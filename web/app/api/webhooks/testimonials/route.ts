import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders } from "@/lib/portal/trip-helpers";
import { notifySuperAdminNewTestimonial } from "@/lib/testimonials/notifySuperAdmin";

export const runtime = "nodejs";

/**
 * POST /api/webhooks/testimonials
 * Real-time ingestion endpoint for Google Feedback Form submissions.
 * Auth: x-smv-webhook-secret === process.env.TESTIMONIALS_WEBHOOK_SECRET
 */
export async function POST(request: Request) {
  try {
    const expectedSecret = (process.env.TESTIMONIALS_WEBHOOK_SECRET || "").trim();
    if (!expectedSecret) {
      return NextResponse.json(
        { ok: false, message: "Testimonials webhook secret is not configured." },
        { status: 503 }
      );
    }

    const providedSecret = (request.headers.get("x-smv-webhook-secret") || "").trim();
    if (!providedSecret || providedSecret !== expectedSecret) {
      return NextResponse.json(
        { ok: false, message: "Invalid webhook secret." },
        { status: 401 }
      );
    }

    const body = await request.json();
    const responseId = String(body?.response_id || "").trim();
    const authorName = String(body?.author_name || "").trim();
    const authorEmail = body?.author_email ? String(body.author_email).trim().toLowerCase() : null;
    const destinationOrTrip = body?.destination_or_trip
      ? String(body.destination_or_trip).trim()
      : null;
    const reviewText = String(body?.review_text || "").trim();
    const rawRating = Number(body?.rating ?? 5);
    const rating = Number.isFinite(rawRating)
      ? Math.min(5, Math.max(1, Math.round(rawRating)))
      : 5;

    if (!responseId || !authorName || !reviewText) {
      return NextResponse.json(
        { ok: false, message: "response_id, author_name, and review_text are required." },
        { status: 400 }
      );
    }

    const config = getSupabaseAdminConfig();
    if (!config) {
      return NextResponse.json(
        { ok: false, message: "Database configuration missing." },
        { status: 500 }
      );
    }

    const headers = getAdminHeaders(config.secretKey, {
      Prefer: "resolution=ignore-duplicates,return=representation",
    });

    const insertRes = await fetch(
      `${config.projectUrl}/rest/v1/testimonials?on_conflict=external_id`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          external_id: responseId,
          source: "google_form",
          author_name: authorName,
          author_email: authorEmail,
          destination_or_trip: destinationOrTrip,
          rating,
          review_text: reviewText,
          published_text: reviewText,
          status: "pending",
        }),
        signal: AbortSignal.timeout(6000),
      }
    );

    if (!insertRes.ok) {
      const errText = await insertRes.text();
      return NextResponse.json(
        { ok: false, message: `Failed to store testimonial: ${errText}` },
        { status: 502 }
      );
    }

    const rows: any[] = await insertRes.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      return NextResponse.json({
        ok: true,
        deduplicated: true,
        emailSent: false,
        message: "Duplicate response_id ignored.",
      });
    }

    const created = rows[0];
    const emailSent = await notifySuperAdminNewTestimonial({
      source: "google_form",
      authorName,
      destinationOrTrip,
      rating,
      reviewText,
    });

    return NextResponse.json(
      {
        ok: true,
        deduplicated: false,
        id: created.id,
        status: created.status,
        emailSent,
      },
      { status: 201 }
    );
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Webhook processing failed." },
      { status: 500 }
    );
  }
}
