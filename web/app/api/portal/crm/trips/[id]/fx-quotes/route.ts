import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, logTripEvent, requireTripOwnershipForDeskUser, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { computeBufferedInrCost } from "@/lib/portal/r172-ontrip-fx";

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
    `${config.projectUrl}/rest/v1/workspace_trip_fx_quotes?trip_id=eq.${encodeURIComponent(id)}&order=created_at.desc`,
    { headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  const fxQuotes = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, fxQuotes });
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
    vendorName?: string;
    currency?: string;
    foreignAmount?: number;
    spotRate?: number;
    bufferPct?: number;
    expiryDate?: string | null;
    notes?: string | null;
  };

  if (!body.vendorName?.trim() || Number(body.foreignAmount || 0) <= 0 || Number(body.spotRate || 0) <= 0) {
    return NextResponse.json(
      { ok: false, message: "Vendor/DMC name, foreign amount, and spot FX rate are required." },
      { status: 400 }
    );
  }

  const { inrCost } = computeBufferedInrCost({
    foreignAmount: Number(body.foreignAmount),
    spotRate: Number(body.spotRate),
    bufferPct: Number(body.bufferPct ?? 2),
  });

  const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });
  const insRes = await fetch(`${config.projectUrl}/rest/v1/workspace_trip_fx_quotes`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      trip_id: id,
      vendor_name: body.vendorName.trim(),
      currency: (body.currency || "USD").trim().toUpperCase(),
      foreign_amount: Number(body.foreignAmount),
      spot_rate: Number(body.spotRate),
      buffer_pct: Number(body.bufferPct ?? 2),
      expiry_date: body.expiryDate ? body.expiryDate.slice(0, 10) : null,
      inr_cost: inrCost,
      notes: body.notes?.trim() || null,
      created_by: caller.userId || null,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!insRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to save FX quote." }, { status: 500 });
  }
  const saved = (await insRes.json()) as Array<Record<string, unknown>>;

  await logTripEvent({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    tripId: id,
    actorId: caller.userId,
    actorName: caller.displayName,
    eventType: "FX_QUOTE_RECORDED",
    newState: {
      vendor_name: body.vendorName.trim(),
      currency: (body.currency || "USD").trim().toUpperCase(),
      foreign_amount: Number(body.foreignAmount),
      inr_cost: inrCost,
    },
    comment: `FX Costing (${body.vendorName.trim()}): ${(body.currency || "USD").toUpperCase()} ${body.foreignAmount} @ ${body.spotRate} (+${body.bufferPct ?? 2}% buffer) = ₹${inrCost.toLocaleString("en-IN")}`,
  });

  return NextResponse.json({ ok: true, fxQuote: saved[0] });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const { searchParams } = new URL(request.url);
  const fxId = searchParams.get("fxId");
  if (!fxId) {
    return NextResponse.json({ ok: false, message: "fxId is required" }, { status: 400 });
  }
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
  await fetch(
    `${config.projectUrl}/rest/v1/workspace_trip_fx_quotes?id=eq.${encodeURIComponent(fxId)}&trip_id=eq.${encodeURIComponent(id)}`,
    { method: "DELETE", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(4000) }
  );
  return NextResponse.json({ ok: true });
}
