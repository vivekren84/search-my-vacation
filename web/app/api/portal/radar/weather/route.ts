import { NextResponse } from "next/server";
import { fetchDestinationWeather } from "@/lib/portal/radar-weather";
import { requireStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * GET /api/portal/radar/weather?destinations=Sri%20Lanka,Andaman
 * Fetches live weather + critical disruption advisories (fog, flight delay risk, high wind, storms)
 * for active/upcoming trip destinations.
 */
export async function GET(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  const { searchParams } = new URL(request.url);
  const raw = searchParams.get("destinations") || "";
  const destinations = Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 10);

  if (destinations.length === 0) {
    return NextResponse.json({ ok: true, reports: [] });
  }

  const reports = await Promise.all(destinations.map((dest) => fetchDestinationWeather(dest)));

  return NextResponse.json({
    ok: true,
    reports: destinations.map((dest, idx) => ({
      destination: dest,
      weather: reports[idx],
    })),
  });
}
