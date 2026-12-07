import type { RaahiMoodId } from "../../config/raahi.config";
import { RAAHI_DESTINATION_MATRIX } from "./matrix";
import type { TripFitInput, TripFitResultItem } from "./types";

/**
 * Compute explainable Raahi Score across 3 pillars (M3 scope without cost bands):
 * - Mood & Pace Fit (35 pts)
 * - Seasonality & Weather Window (35 pts)
 * - Family Comfort & Feasibility (30 pts)
 */
export function runRaahiTripFit(input: TripFitInput, limit = 6): TripFitResultItem[] {
  const scopeFilter = input.scopeFilter || "All";
  const candidates = RAAHI_DESTINATION_MATRIX.filter((d) =>
    scopeFilter === "All" ? true : d.scope === scopeFilter
  );

  const selectedMoods: RaahiMoodId[] = input.moods.length > 0 ? input.moods : ["relax"];
  const hasSeniors = input.seniors > 0;
  const hasKids = input.children > 0;

  const scored: TripFitResultItem[] = candidates.map((dest) => {
    // 1. Mood & Pace Fit (0-35)
    const matchedMoods = selectedMoods.filter((m) => dest.moods.includes(m));
    const moodRatio = matchedMoods.length / selectedMoods.length;
    let moodAndPace = Math.round(14 + moodRatio * 18);
    if (input.nights >= dest.idealNights[0] && input.nights <= dest.idealNights[1]) {
      moodAndPace += 3;
    }
    if (
      input.consentedSignals?.preferredMoods?.some((pm) => dest.moods.includes(pm)) ||
      input.consentedSignals?.preferredDestinations?.includes(dest.slug)
    ) {
      moodAndPace = Math.min(35, moodAndPace + 2);
    }

    // 2. Seasonality (0-35)
    let seasonality = 22;
    let seasonBadge: TripFitResultItem["seasonBadge"] = "Shoulder Window";
    if (dest.peakMonths.includes(input.travelMonth)) {
      seasonality = 35;
      seasonBadge = "Peak Window";
    } else if (dest.avoidMonths.includes(input.travelMonth)) {
      seasonality = 11;
      seasonBadge = "Off-Season Advisory";
    }

    // 3. Family Comfort & Feasibility (0-30)
    let familyFeasibility = 30;
    const advisories: string[] = [];

    if (input.nights < dest.minRecommendedNights) {
      familyFeasibility -= 10;
      advisories.push(
        `${dest.name} works best with at least ${dest.minRecommendedNights} nights (you selected ${input.nights}N).`
      );
    }
    if (hasSeniors && !dest.seniorFriendly) {
      familyFeasibility -= 11;
      advisories.push(
        `Involves ${dest.transferHours}+ hr mountain drives; ask a Journey Designer to pace single-base stays for seniors.`
      );
    } else if (hasSeniors && dest.transferHours >= 4) {
      familyFeasibility -= 4;
      advisories.push(
        `Road transfers average ~${dest.transferHours} hrs; we recommend breaking the drive with a midpoint rest.`
      );
    }
    if (hasKids && !dest.kidFriendly) {
      familyFeasibility -= 7;
      advisories.push(`Longer transit hours may feel tiring for younger children.`);
    }
    if (seasonBadge === "Off-Season Advisory") {
      advisories.push(
        `${input.travelMonth} falls outside peak window for ${dest.name}; check weather/park closures with our team.`
      );
    }
    familyFeasibility = Math.max(8, familyFeasibility);

    const raahiScore = Math.min(99, moodAndPace + seasonality + familyFeasibility);

    const whyItFits: string[] = [];
    if (matchedMoods.length > 0) {
      whyItFits.push(`Strong match for ${matchedMoods.join(" & ")}`);
    }
    whyItFits.push(`${seasonBadge} in ${input.travelMonth}`);
    if (dest.seniorFriendly && hasSeniors) {
      whyItFits.push("Comfortable pacing for senior travellers");
    } else if (dest.kidFriendly && hasKids) {
      whyItFits.push("Family & child-friendly rhythm");
    }
    whyItFits.push(dest.feasibilityNote);

    // 4. RAAHI-02 Two-Bucket Cost Estimator (zero hotel vs. cab split)
    const totalTravellers = Math.max(1, input.adults + input.seniors + input.children * 0.65);
    const nightsCount = Math.max(2, input.nights);
    const seasonMultiplier =
      seasonBadge === "Peak Window" ? 1.18 : seasonBadge === "Off-Season Advisory" ? 0.88 : 1.0;
    const basePerNightPerTraveller = dest.scope === "International" ? 11500 : 6800;
    const landMid = Math.round(
      (basePerNightPerTraveller * nightsCount * totalTravellers * seasonMultiplier) / 1000
    ) * 1000;
    const landMin = Math.round((landMid * 0.9) / 1000) * 1000;
    const landMax = Math.round((landMid * 1.18) / 1000) * 1000;

    const flightPerHeadMin = dest.scope === "International" ? 28000 : 7500;
    const flightPerHeadMax = dest.scope === "International" ? 48000 : 14500;
    const flightHeadCount = Math.max(1, input.adults + input.seniors + input.children);
    const flightMin = Math.round((flightPerHeadMin * flightHeadCount) / 1000) * 1000;
    const flightMax = Math.round((flightPerHeadMax * flightHeadCount) / 1000) * 1000;
    const outOfPocketBufferInr =
      Math.round(((dest.scope === "International" ? 3500 : 1800) * nightsCount * flightHeadCount) / 500) *
      500;

    return {
      slug: dest.slug,
      name: dest.name,
      regionLabel: dest.regionLabel,
      scope: dest.scope,
      copy: dest.copy,
      imageKey: dest.imageKey,
      raahiScore,
      scoreBreakdown: {
        moodAndPace,
        seasonality,
        familyFeasibility,
      },
      seasonBadge,
      whyItFits,
      feasibilityAdvisories: advisories,
      recommendedNightsLabel: `${dest.idealNights[0]}–${dest.idealNights[1]} Nights`,
      costEstimate: {
        landJourneyInrRange: [landMin, landMax],
        indicativeFlightTrainInrRange: [flightMin, flightMax],
        outOfPocketBufferInr,
        protectedInclusions: [
          "Handpicked stays & daily breakfast",
          "Dedicated private vehicle, tolls, permits & driver allowance",
          "24×7 Search My Vacation ground concierge",
        ],
        explicitExclusions: [
          "Flights / train fares (booked transparently at actuals)",
          "Monument tickets, tips & personal café stops",
        ],
      },
    };
  });

  return scored.sort((a, b) => b.raahiScore - a.raahiScore).slice(0, limit);
}
