/**
 * Automated Verification Suite for SMV Release 1.6 Milestone 3
 * Covers RAAHI-01, V-02 (hidden clusters), V-04 (feasibility), AI-04, and 27 curated destinations.
 */
import { RAAHI_GUEST_FREE_RUN_LIMIT } from "../../../config/raahi.config";
import { runRaahiTripFit } from "../engine";
import { RAAHI_DESTINATION_MATRIX } from "../matrix";

let checks = 0;
function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`[R1.6 M3 Verification FAILED] ${message}`);
  }
  checks++;
}

async function run() {
  console.log("=== STARTING SMV RELEASE 1.6 MILESTONE 3 VERIFICATION SUITE ===");

  // 1. Matrix covers all active curated destinations & guest run cap = 2
  assert(RAAHI_DESTINATION_MATRIX.length >= 27, "Matrix covers all 27+ active curated destinations");
  assert(RAAHI_GUEST_FREE_RUN_LIMIT === 2, "Guest free TripFit run limit is set to 2");

  // 2. V-02 Guardrail: Internal cluster labels NEVER leak into TripFit output
  const results = runRaahiTripFit({
    moods: ["relax", "memory-makers"],
    departureCity: "Chennai",
    travelMonth: "December",
    nights: 5,
    adults: 2,
    children: 1,
    seniors: 2,
  });
  assert(results.length === 6, "TripFit returns top 6 ranked destinations");
  const serialized = JSON.stringify(results);
  assert(!serialized.includes("internalCluster"), "V-02: internalCluster field is stripped from results");
  assert(!serialized.includes("coastal-slow"), "V-02: internal taxonomy labels do not appear in results");
  assert(!serialized.includes("highland-retreat"), "V-02: internal highland taxonomy hidden");

  // 3. V-04 Feasibility Intelligence: Senior-unfriendly mountain destination warns when seniors > 0
  const allResults = runRaahiTripFit(
    {
      moods: ["escape"],
      departureCity: "Delhi NCR",
      travelMonth: "July",
      nights: 3,
      adults: 2,
      children: 0,
      seniors: 2,
      scopeFilter: "Domestic",
    },
    30
  );
  const northeast = allResults.find((r) => r.slug === "northeast");
  assert(Boolean(northeast), "Northeast present in Domestic results");
  assert(
    (northeast?.feasibilityAdvisories.length ?? 0) >= 2,
    "V-04: Advisories triggered for short nights, senior mountain drives, and off-season July"
  );

  // 4. International filter works cleanly
  const intl = runRaahiTripFit({
    moods: ["explore", "romance"],
    departureCity: "Chennai",
    travelMonth: "March",
    nights: 7,
    adults: 2,
    children: 0,
    seniors: 0,
    scopeFilter: "International",
  });
  assert(intl.every((r) => r.scope === "International"), "Scope filter returns International destinations only");

  // 5. AI-04 Consented Preference Boost
  const boosted = runRaahiTripFit({
    moods: ["relax"],
    departureCity: "Chennai",
    travelMonth: "December",
    nights: 5,
    adults: 2,
    children: 0,
    seniors: 0,
    consentedSignals: { preferredMoods: ["relax"], preferredDestinations: ["kerala"] },
  });
  assert(boosted[0].raahiScore >= 85, "AI-04: Consented preference signals contribute cleanly to score");

  console.log(`=== R1.6 M3 VERIFICATION PASSED (${checks} assertions) ===`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
