/**
 * RAAHI-02 / CRM-17-05: Two-Bucket Cost Model Enforcement
 * Client-facing itineraries, proposals, letterhead quotations, and Zoho Quote
 * line descriptions must never expose standalone hotel room rates vs. cab rates.
 */

export interface TwoBucketSummary {
  bucket1Title: string;
  bucket1AmountInr: number;
  bucket1Description: string;
  bucket2Title: string;
  bucket2Description: string;
  inclusions: string[];
  exclusions: string[];
  outOfPocketBuffer: string;
}

export function buildTwoBucketSummary(params: {
  quotePriceInr: number;
  indicativeFlightsBand?: string | null;
  inclusions?: string[];
  exclusions?: string[];
  outOfPocketBuffer?: string | null;
}): TwoBucketSummary {
  return {
    bucket1Title: "Bucket 1 — All-In Curated Land Journey",
    bucket1AmountInr: Math.max(0, Number(params.quotePriceInr || 0)),
    bucket1Description:
      "Consolidated package covering curated stays, meal plans, dedicated private vehicle & transfers, driver allowances, tolls/permits, applicable taxes, and 24×7 ground concierge.",
    bucket2Title: "Bucket 2 — Indicative Flights / Train",
    bucket2Description:
      params.indicativeFlightsBand?.trim() ||
      "Booked at actuals (indicative fare band shared separately unless explicitly bundled).",
    inclusions:
      params.inclusions && params.inclusions.length > 0
        ? params.inclusions
        : [
            "Curated accommodation & specified meal plan",
            "Dedicated private vehicle, driver allowance, tolls & parking",
            "24×7 Search My Vacation ground concierge",
          ],
    exclusions:
      params.exclusions && params.exclusions.length > 0
        ? params.exclusions
        : [
            "Flights / Rail tickets (booked at actuals)",
            "Personal expenses, tips, and optional adventure activities",
          ],
    outOfPocketBuffer:
      params.outOfPocketBuffer?.trim() || "₹5,000 – ₹10,000 recommended for personal meals & incidentals",
  };
}

const COMPONENT_SPLIT_PATTERN =
  /(hotel\s*(rate|cost|price)|per\s*night\s*₹|cab\s*(rate|cost|price)|per\s*day\s*cab)/i;

export function hasComponentRateSplit(text: string): boolean {
  return COMPONENT_SPLIT_PATTERN.test(text);
}
