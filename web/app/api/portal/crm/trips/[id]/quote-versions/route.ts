import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  getAdminHeaders,
  hasProhibitedBrandTerm,
  logTripEvent,
  requireTripOwnershipForDeskUser,
  resolveStaffCaller,
} from "@/lib/portal/trip-helpers";
import {
  computeQuoteVersionDiff,
  type QuoteOptionTier,
} from "@/lib/portal/r172-variants-feedback";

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
    `${config.projectUrl}/rest/v1/workspace_quote_versions?trip_id=eq.${encodeURIComponent(id)}&order=version_number.desc`,
    { headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  const versions = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, versions });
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
  const body = (await request.json().catch(() => ({}))) as {
    travelDatesLabel?: string;
    paxSummary?: string;
    options?: QuoteOptionTier[];
  };

  if (hasProhibitedBrandTerm(body)) {
    return NextResponse.json(
      { ok: false, message: "Brand Tone Guardrail: Prohibited terminology detected." },
      { status: 400 }
    );
  }

  const options = Array.isArray(body.options) ? body.options : [];
  if (options.length === 0) {
    return NextResponse.json(
      { ok: false, message: "At least one curated quote option is required." },
      { status: 400 }
    );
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
  const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });

  // Fetch latest snapshot to compute version_number + diff_summary
  const prevRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_quote_versions?trip_id=eq.${encodeURIComponent(id)}&order=version_number.desc&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(4000) }
  );
  const prevRows = prevRes.ok ? ((await prevRes.json()) as Array<Record<string, any>>) : [];
  const prev = prevRows[0] ?? null;
  const nextVersion = prev ? Number(prev.version_number || 0) + 1 : 1;

  const normalizedOptions: QuoteOptionTier[] = options.map((opt, idx) => {
    const land = Math.max(0, Number(opt.landJourneyTotal || 0));
    const flights = Math.max(0, Number(opt.flightsTrainTotal || 0));
    return {
      tierLabel: (opt.tierLabel || `Option ${String.fromCharCode(65 + idx)}`).trim(),
      title: (opt.title || `Curated Tier ${idx + 1}`).trim(),
      stayCategory: (opt.stayCategory || "4-Star Premier").trim(),
      landJourneyTotal: land,
      flightsTrainTotal: flights,
      totalPrice: land + flights,
      inclusions: (opt.inclusions || "").trim(),
    };
  });

  const diffSummary = computeQuoteVersionDiff(
    prev
      ? {
          travelDatesLabel: String(prev.travel_dates_label || ""),
          paxSummary: String(prev.pax_summary || ""),
          options: Array.isArray(prev.options_json) ? prev.options_json : [],
        }
      : null,
    {
      travelDatesLabel: (body.travelDatesLabel || "").trim(),
      paxSummary: (body.paxSummary || "").trim(),
      options: normalizedOptions,
    }
  );

  const insRes = await fetch(`${config.projectUrl}/rest/v1/workspace_quote_versions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      trip_id: id,
      version_number: nextVersion,
      travel_dates_label: (body.travelDatesLabel || "").trim() || null,
      pax_summary: (body.paxSummary || "").trim() || null,
      options_json: normalizedOptions,
      diff_summary: diffSummary,
      created_by: caller.userId || null,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!insRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to save quote version." }, { status: 500 });
  }
  const saved = (await insRes.json()) as Array<Record<string, unknown>>;

  await logTripEvent({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    tripId: id,
    actorId: caller.userId,
    actorName: caller.displayName,
    eventType: "QUOTE_VERSION_SAVED",
    newState: { version_number: nextVersion, diff_summary: diffSummary },
    comment: `Saved Proposal v${nextVersion} (${diffSummary})`,
  });

  return NextResponse.json({ ok: true, version: saved[0] });
}
