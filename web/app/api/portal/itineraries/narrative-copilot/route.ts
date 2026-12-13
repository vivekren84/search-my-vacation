import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, hasProhibitedBrandTerm, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    destination?: string;
    durationDays?: number;
    partyType?: string;
    pacing?: string;
  };

  const destination = (body.destination || "").trim();
  if (!destination) {
    return NextResponse.json({ ok: false, message: "destination is required" }, { status: 400 });
  }
  const days = Math.max(1, Math.min(21, Number(body.durationDays || 5)));
  const partyType = (body.partyType || "Family").trim();
  const pacing = (body.pacing || "Balanced").trim();

  const headers = getAdminHeaders(config.secretKey);
  const [destRes, circuitRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/destinations?name=ilike.*${encodeURIComponent(destination)}*&select=name,region,country,highlights,best_months&limit=3`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/regional_circuits?title=ilike.*${encodeURIComponent(destination)}*&select=title,region,summary,recommended_days&limit=3`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    ),
  ]);

  const destRows = destRes.ok ? ((await destRes.json()) as Array<Record<string, unknown>>) : [];
  const circuitRows = circuitRes.ok ? ((await circuitRes.json()) as Array<Record<string, unknown>>) : [];

  const matchedDest = destRows[0];
  const matchedCircuit = circuitRows[0];

  const regionLabel = String(matchedDest?.region || matchedCircuit?.region || "Curated Region");
  const baseSummary = String(
    matchedCircuit?.summary ||
      `A ${days}-day ${pacing.toLowerCase()} ${partyType.toLowerCase()} journey through ${destination} (${regionLabel}), designed with unhurried transfers, handpicked stays, and high-touch ground support.`
  );

  const dayDrafts = Array.from({ length: days }, (_, idx) => {
    const dayNum = idx + 1;
    if (dayNum === 1) {
      return {
        dayNumber: dayNum,
        title: `Arrival in ${destination} & Gentle Settling-In`,
        narrative: `Private airport/station welcome and unhurried transfer to your curated stay. Evening at leisure to acclimatize and enjoy local cuisine.`,
      };
    }
    if (dayNum === days) {
      return {
        dayNumber: dayNum,
        title: `Leisure Morning & Departure`,
        narrative: `Unhurried breakfast followed by private transfer for your onward journey. More than a trip, It’s an Experience.`,
      };
    }
    return {
      dayNumber: dayNum,
      title: `${destination} Curated Exploration — Day ${dayNum}`,
      narrative: `Paced morning discovery in ${regionLabel} with dedicated private vehicle, followed by an unhurried afternoon tailored for ${partyType.toLowerCase()} comfort.`,
    };
  });

  const combinedText = `${baseSummary} ${dayDrafts.map((d) => `${d.title} ${d.narrative}`).join(" ")}`;
  if (hasProhibitedBrandTerm(combinedText)) {
    return NextResponse.json(
      { ok: false, message: "Draft blocked by Brand Tone Mandate filter." },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    groundedInDb: Boolean(matchedDest || matchedCircuit),
    circuitSummary: baseSummary,
    dayDrafts,
  });
}
