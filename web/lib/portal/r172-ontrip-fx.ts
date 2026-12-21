/**
 * Release 1.7.2 Milestone 3 — MH-06, NH-01A & NH-01B Pure Helpers
 */

export type RateCardValidityStatus = "active" | "expiring_soon" | "expired" | "unset";

export function getRateCardValidityStatus(
  validTo: string | null | undefined,
  todayIso = new Date().toISOString().slice(0, 10)
): { status: RateCardValidityStatus; label: string } {
  if (!validTo) {
    return { status: "unset", label: "Validity Unset" };
  }
  const endMs = Date.parse(`${validTo.slice(0, 10)}T00:00:00Z`);
  const todayMs = Date.parse(`${todayIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(endMs) || Number.isNaN(todayMs)) {
    return { status: "unset", label: "Validity Unset" };
  }
  const daysLeft = Math.round((endMs - todayMs) / 86_400_000);
  if (daysLeft < 0) {
    return { status: "expired", label: "Expired" };
  }
  if (daysLeft <= 14) {
    return { status: "expiring_soon", label: `Expiring in ${daysLeft}d` };
  }
  return { status: "active", label: "Active" };
}

export function buildAvailabilityCheckDraft(params: {
  vendorName: string;
  destination?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  paxSummary?: string | null;
}): string {
  const dest = params.destination || "upcoming itinerary";
  const dates =
    params.startDate && params.endDate
      ? `${params.startDate.slice(0, 10)} to ${params.endDate.slice(0, 10)}`
      : params.startDate?.slice(0, 10) || "dates TBD";
  const pax = params.paxSummary || "2 Adults";
  return `Hello ${params.vendorName}, please confirm current availability and contracted rates for ${dest} (${dates}, ${pax}). Reference: Search My Vacation.`;
}

export const SUPPORTED_FX_CURRENCIES = ["USD", "EUR", "SGD", "AED", "THB", "GBP", "AUD", "CHF"] as const;

export function computeBufferedInrCost(params: {
  foreignAmount: number;
  spotRate: number;
  bufferPct: number;
}): { effectiveRate: number; inrCost: number } {
  const amt = Math.max(0, Number(params.foreignAmount || 0));
  const rate = Math.max(0, Number(params.spotRate || 0));
  const buffer = Math.max(0, Number(params.bufferPct || 0));
  const effectiveRate = rate * (1 + buffer / 100);
  const inrCost = Math.round(amt * effectiveRate);
  return { effectiveRate, inrCost };
}
