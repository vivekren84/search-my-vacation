/**
 * Release 1.7.2 Milestone 4 — NH-02 (Quote Variants & Diffs) & NH-06 (Post-Trip Feedback Routing)
 */

export interface QuoteOptionTier {
  tierLabel: string; // e.g., "Option A — Signature"
  title: string;
  stayCategory: string;
  landJourneyTotal: number;
  flightsTrainTotal: number;
  totalPrice: number;
  inclusions: string;
}

export interface QuoteSnapshotInput {
  travelDatesLabel: string;
  paxSummary: string;
  options: QuoteOptionTier[];
}

export function computeQuoteVersionDiff(
  prev: QuoteSnapshotInput | null,
  next: QuoteSnapshotInput
): string {
  if (!prev) {
    return `Initial snapshot (${next.options.length} option${next.options.length === 1 ? "" : "s"})`;
  }
  const diffs: string[] = [];
  if (prev.travelDatesLabel !== next.travelDatesLabel) {
    diffs.push(`Dates: ${prev.travelDatesLabel || "TBD"} -> ${next.travelDatesLabel || "TBD"}`);
  }
  if (prev.paxSummary !== next.paxSummary) {
    diffs.push(`Pax: ${prev.paxSummary || "—"} -> ${next.paxSummary || "—"}`);
  }
  const prevPrimary = prev.options[0];
  const nextPrimary = next.options[0];
  if (prevPrimary && nextPrimary) {
    if (prevPrimary.stayCategory !== nextPrimary.stayCategory) {
      diffs.push(`Stay Tier: ${prevPrimary.stayCategory} -> ${nextPrimary.stayCategory}`);
    }
    const delta = Number(nextPrimary.totalPrice || 0) - Number(prevPrimary.totalPrice || 0);
    if (delta !== 0) {
      const sign = delta > 0 ? "+" : "-";
      diffs.push(`Option A Price: ${sign}₹${Math.abs(delta).toLocaleString("en-IN")}`);
    }
  }
  if (prev.options.length !== next.options.length) {
    diffs.push(`Options count: ${prev.options.length} -> ${next.options.length}`);
  }
  return diffs.length > 0 ? diffs.join(" | ") : "Minor wording / inclusion update";
}

export type FeedbackRoutingTarget = "google_reviews" | "private_recovery_task";

export function routePostTripRating(rating: number): FeedbackRoutingTarget {
  if (rating >= 4) return "google_reviews";
  return "private_recovery_task";
}
