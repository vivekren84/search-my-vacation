export const PLANNER_BRAND_NAME = "Raahi";
export const PLANNER_TAGLINE = "Before You Book, Search My Vacation.";
export const RAAHI_GUEST_FREE_RUN_LIMIT = 2;

/**
 * MH-07: Master feature flag controlling public visibility of Raahi.
 * Defaults to false until team relaunch; preserves all components, routes, and DB data.
 */
export function isRaahiPublicEnabled(): boolean {
  return process.env.NEXT_PUBLIC_RAAHI_PUBLIC_ENABLED === "true";
}

/**
 * MH-07: Staff CRM feature flag for Raahi surfaces (Compare Deals, Raahi badges/tasks).
 * Defaults to false until Raahi requirements are finalized; preserves all code and DB records.
 */
export function isRaahiCrmEnabled(): boolean {
  return process.env.NEXT_PUBLIC_RAAHI_CRM_ENABLED === "true" || isRaahiPublicEnabled();
}

export const RAAHI_MOODS = [
  { id: "relax", label: "Relax", hint: "Unhurried mornings, scenic calm, zero rush" },
  { id: "explore", label: "Explore", hint: "Culture, heritage, local stories & discovery" },
  { id: "celebrate", label: "Celebrate", hint: "Milestones, anniversaries & memorable stays" },
  { id: "romance", label: "Romance", hint: "Intimate settings, privacy & golden hours" },
  { id: "escape", label: "Escape", hint: "Mountains, forests, islands & fresh air" },
  { id: "memory-makers", label: "Memory Makers", hint: "Multi-gen & family-friendly bonding" },
] as const;

export type RaahiMoodId = (typeof RAAHI_MOODS)[number]["id"];

export const RAAHI_DEPARTURE_CITIES = [
  "Chennai",
  "Bengaluru",
  "Mumbai",
  "Delhi NCR",
  "Hyderabad",
  "Kochi",
  "Pune",
  "Kolkata",
  "Other",
] as const;

export const RAAHI_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export const TRAVEL_MONTH_OPTIONS = [
  ...RAAHI_MONTHS,
  "Flexible / Not Decided Yet",
] as const;

export const STAY_CATEGORY_OPTIONS = [
  "Budget / Value Stays",
  "3-Star Comfort",
  "4-Star Premier",
  "5-Star Signature",
  "Boutique / Heritage Retreats",
] as const;
