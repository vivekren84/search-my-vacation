import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, logTripEvent, requireTripOwnershipForDeskUser, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }
  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trip_amendments?trip_id=eq.${encodeURIComponent(id)}&order=created_at.desc`,
    { headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  const amendments = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, amendments });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }
  const ownershipBlock = await requireTripOwnershipForDeskUser({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    tripId: id,
    caller,
  });
  if (ownershipBlock) return ownershipBlock;

  const body = (await request.json().catch(() => ({}))) as {
    incidentType?: string;
    description?: string;
    costDeltaInr?: number;
    emergencyContactVerified?: boolean;
  };

  const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });

  if (typeof body.emergencyContactVerified === "boolean" && !body.description?.trim()) {
    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        emergency_contact_verified: body.emergencyContactVerified,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    });
    return NextResponse.json({ ok: true, emergencyContactVerified: body.emergencyContactVerified });
  }

  if (!body.description?.trim()) {
    return NextResponse.json({ ok: false, message: "Amendment / incident description is required." }, { status: 400 });
  }

  const costDeltaInr = Number(body.costDeltaInr || 0);
  const insRes = await fetch(`${config.projectUrl}/rest/v1/workspace_trip_amendments`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      trip_id: id,
      incident_type: (body.incidentType || "On-Trip Amendment").trim(),
      description: body.description.trim(),
      cost_delta_inr: costDeltaInr,
      logged_by: caller.userId || null,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!insRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to log on-trip amendment." }, { status: 500 });
  }
  const saved = (await insRes.json()) as Array<Record<string, unknown>>;

  await logTripEvent({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    tripId: id,
    actorId: caller.userId,
    actorName: caller.displayName,
    eventType: "ON_TRIP_AMENDMENT_LOGGED",
    newState: { incident_type: body.incidentType || "On-Trip Amendment", cost_delta_inr: costDeltaInr },
    comment: `${body.incidentType || "Amendment"}: ${body.description.trim()}${costDeltaInr !== 0 ? ` (Cost delta: ₹${costDeltaInr.toLocaleString("en-IN")})` : ""}`,
  });

  return NextResponse.json({ ok: true, amendment: saved[0] });
}
