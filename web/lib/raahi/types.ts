import type { RaahiMoodId } from "../../config/raahi.config";

export type InternalClusterId =
  | "coastal-slow"
  | "highland-retreat"
  | "heritage-circuit"
  | "island-escape"
  | "wilderness-sanctuary"
  | "urban-contrast";

export interface DestinationMatrixEntry {
  slug: string;
  name: string;
  regionLabel: string;
  scope: "Domestic" | "International";
  copy: string;
  imageKey: string;
  // V-02 Internal Cluster (NEVER exposed in customer-facing API/UI)
  internalCluster: InternalClusterId;
  moods: RaahiMoodId[];
  // V-04 Feasibility Intelligence
  minRecommendedNights: number;
  idealNights: [number, number];
  transferHours: number;
  seniorFriendly: boolean;
  kidFriendly: boolean;
  peakMonths: string[];
  shoulderMonths: string[];
  avoidMonths: string[];
  feasibilityNote: string;
}

export interface TripFitInput {
  moods: RaahiMoodId[];
  departureCity: string;
  travelMonth: string;
  nights: number;
  adults: number;
  children: number;
  seniors: number;
  scopeFilter?: "All" | "Domestic" | "International";
  consentedSignals?: {
    preferredMoods?: RaahiMoodId[];
    preferredDestinations?: string[];
  };
}

export interface TripFitResultItem {
  slug: string;
  name: string;
  regionLabel: string;
  scope: "Domestic" | "International";
  copy: string;
  imageKey: string;
  raahiScore: number;
  scoreBreakdown: {
    moodAndPace: number;
    seasonality: number;
    familyFeasibility: number;
  };
  seasonBadge: "Peak Window" | "Shoulder Window" | "Off-Season Advisory";
  whyItFits: string[];
  feasibilityAdvisories: string[];
  recommendedNightsLabel: string;
  costEstimate: {
    landJourneyInrRange: [number, number];
    indicativeFlightTrainInrRange: [number, number];
    outOfPocketBufferInr: number;
    protectedInclusions: string[];
    explicitExclusions: string[];
  };
}
