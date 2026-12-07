export type MembershipTierId = "explorer_free" | "blueprint_pass" | "travel_club";

export const MEMBERSHIP_TIER_RANK: Record<MembershipTierId, number> = {
  explorer_free: 0,
  blueprint_pass: 1,
  travel_club: 2,
};

export interface MembershipTierConfig {
  id: MembershipTierId;
  name: string;
  priceInr: number;
  billingLabel: string;
  validityDays: number | null;
  dealAuditQuota: number;
  creditAmountInr: number;
  minTripValueInr: number;
  creditValidityDays: number;
  highlights: string[];
}

export const RAAHI_MEMBERSHIP_TIERS: Record<MembershipTierId, MembershipTierConfig> = {
  explorer_free: {
    id: "explorer_free",
    name: "Raahi Explorer",
    priceInr: 0,
    billingLabel: "Free forever",
    validityDays: null,
    dealAuditQuota: 0,
    creditAmountInr: 0,
    minTripValueInr: 0,
    creditValidityDays: 0,
    highlights: [
      "Mood-first destination matching & Explainable Raahi Score",
      "Two-bucket indicative budgets & feasibility advisories",
      "Wishlist & shareable Family Decision Board",
    ],
  },
  blueprint_pass: {
    id: "blueprint_pass",
    name: "Raahi Trip Pass",
    priceInr: 999,
    billingLabel: "₹999 / trip",
    validityDays: 180,
    dealAuditQuota: 1,
    creditAmountInr: 999,
    minTripValueInr: 50000,
    creditValidityDays: 180,
    highlights: [
      "1 Human Journey Designer Compare Deals audit within 24 hours",
      "Full All-In Inclusion & Out-of-Pocket Buffer review",
      "100% ₹999 credit adjustable on custom booking ≥ ₹50,000 (180 days)",
    ],
  },
  travel_club: {
    id: "travel_club",
    name: "Raahi Travel Club",
    priceInr: 1499,
    billingLabel: "₹1,499 / year",
    validityDays: 365,
    dealAuditQuota: 3,
    creditAmountInr: 2500,
    minTripValueInr: 75000,
    creditValidityDays: 365,
    highlights: [
      "Up to 3 Human Compare Deals audits per year",
      "Unlimited Annual Vacation Planner & Seasonal Window Alerts",
      "₹2,500 milestone credit on custom holidays ≥ ₹75,000",
    ],
  },
};
