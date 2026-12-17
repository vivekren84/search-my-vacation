import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  getAdminHeaders,
  hasProhibitedBrandTerm,
  resolveStaffCaller,
} from "@/lib/portal/trip-helpers";
import { triggerGoogleReviewsSync } from "@/lib/testimonials/syncGoogleReviews";

export const dynamic = "force-dynamic";

const ALLOWED_STATUSES = new Set(["pending", "approved", "rejected", "all"]);
const MODERATION_DECISIONS = new Set(["approved", "rejected"]);

function isAuthorizedSuperAdmin(caller: {
  email: string;
  role: string;
  userId: string | null;
}): boolean {
  if (!caller.email) return false;
  if (caller.role !== "super_admin") return false;
  return caller.email === "vivek@searchmyvacation.com" || Boolean(caller.userId);
}

export async function GET(request: Request) {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Supabase admin configuration is missing." },
      { status: 500 }
    );
  }

  const { searchParams } = new URL(request.url);
  const caller = await resolveStaffCaller(request, searchParams.get("callerEmail"));
  if (!isAuthorizedSuperAdmin(caller)) {
    return NextResponse.json(
      { error: "Forbidden: super_admin access required." },
      { status: 403 }
    );
  }

  const statusFilter = (searchParams.get("status") || "pending").toLowerCase().trim();
  if (!ALLOWED_STATUSES.has(statusFilter)) {
    return NextResponse.json(
      { error: "Invalid status filter." },
      { status: 400 }
    );
  }

  const headers = getAdminHeaders(config.secretKey);
  const statusQuery =
    statusFilter === "all" ? "" : `&status=eq.${encodeURIComponent(statusFilter)}`;

  const [rowsRes, pendingRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/testimonials?select=*${statusQuery}&order=created_at.desc&limit=100`,
      { headers, cache: "no-store" }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/testimonials?select=id&status=eq.pending`,
      { headers, cache: "no-store" }
    ),
  ]);

  if (!rowsRes.ok) {
    const errText = await rowsRes.text();
    return NextResponse.json(
      { error: "Failed to load testimonials.", detail: errText },
      { status: 502 }
    );
  }

  const testimonials = (await rowsRes.json()) as unknown[];
  const pendingRows = pendingRes.ok ? ((await pendingRes.json()) as unknown[]) : [];

  return NextResponse.json({
    testimonials: Array.isArray(testimonials) ? testimonials : [],
    pendingCount: Array.isArray(pendingRows) ? pendingRows.length : 0,
  });
}

export async function PATCH(request: Request) {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json(
      { error: "Supabase admin configuration is missing." },
      { status: 500 }
    );
  }

  let body: {
    id?: string;
    status?: string;
    published_text?: string | null;
    destination_or_trip?: string | null;
    callerEmail?: string;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const caller = await resolveStaffCaller(request, body.callerEmail);
  if (!isAuthorizedSuperAdmin(caller)) {
    return NextResponse.json(
      { error: "Forbidden: super_admin access required." },
      { status: 403 }
    );
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const status = typeof body.status === "string" ? body.status.toLowerCase().trim() : "";
  if (!id || !MODERATION_DECISIONS.has(status)) {
    return NextResponse.json(
      { error: "Both id and valid status ('approved' | 'rejected') are required." },
      { status: 400 }
    );
  }

  if (body.published_text && hasProhibitedBrandTerm(body.published_text)) {
    return NextResponse.json(
      { error: "Prohibited brand term detected in published_text." },
      { status: 400 }
    );
  }

  if (body.destination_or_trip && hasProhibitedBrandTerm(body.destination_or_trip)) {
    return NextResponse.json(
      { error: "Prohibited brand term detected in destination_or_trip." },
      { status: 400 }
    );
  }

  const patchPayload: Record<string, unknown> = {
    status,
    reviewed_by: caller.userId || null,
    reviewed_at: new Date().toISOString(),
  };

  if (typeof body.published_text === "string") {
    patchPayload.published_text = body.published_text.trim();
  }
  if (typeof body.destination_or_trip === "string") {
    patchPayload.destination_or_trip = body.destination_or_trip.trim() || null;
  }

  const headers = getAdminHeaders(config.secretKey, {
    Prefer: "return=representation",
  });

  const res = await fetch(
    `${config.projectUrl}/rest/v1/testimonials?id=eq.${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify(patchPayload),
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    return NextResponse.json(
      { error: "Failed to update testimonial.", detail: errText },
      { status: 502 }
    );
  }

  const updated = (await res.json()) as unknown[];
  if (!Array.isArray(updated) || updated.length === 0) {
    return NextResponse.json({ error: "Testimonial not found." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    testimonial: updated[0],
  });
}

export async function POST(request: Request) {
  let body: { callerEmail?: string } = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const caller = await resolveStaffCaller(request, body.callerEmail);
  if (!isAuthorizedSuperAdmin(caller)) {
    return NextResponse.json(
      { error: "Forbidden: super_admin access required." },
      { status: 403 }
    );
  }

  const result = await triggerGoogleReviewsSync();
  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.message || "Google Business Reviews sync failed.",
        status: result.status,
      },
      { status: result.statusCode >= 400 ? result.statusCode : 502 }
    );
  }

  return NextResponse.json(result);
}
