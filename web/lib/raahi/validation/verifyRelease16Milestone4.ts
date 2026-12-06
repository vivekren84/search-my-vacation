/**
 * Automated Verification Suite for SMV Release 1.6 Milestone 4
 * Covers RAAHI-03 (Annual Planner), ACCT-06 (Seasonal Alerts + DND), and RAAHI-04 (Human-in-the-Loop Deal Audit).
 */
import {
  ANNUAL_QUARTERS,
  getPeakDestinationsForMonth,
  milestone4TestStore,
} from "../milestone4-service";

let checks = 0;
function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`[R1.6 M4 Verification FAILED] ${message}`);
  }
  checks++;
}

async function run() {
  console.log("=== STARTING SMV RELEASE 1.6 MILESTONE 4 VERIFICATION SUITE ===");
  milestone4TestStore.reset();
  const customerId = "cust-r16-m4";

  // 1. RAAHI-03 Annual Planner
  assert(ANNUAL_QUARTERS.length === 4, "Annual Planner covers all 4 quarters");
  const decPeaks = getPeakDestinationsForMonth("December");
  assert(decPeaks.length > 0 && decPeaks.some((d) => d.slug === "kerala"), "V-04 peak season suggestions returned for December");

  const breaks = milestone4TestStore.addAnnualBreak(customerId, {
    id: "brk-1",
    quarter: "Q4 (Oct–Dec)",
    month: "December",
    breakType: "School Break",
    nights: 6,
    destinationSlug: "kerala",
    destinationName: "Kerala",
    selectedMemberIds: ["self-id"],
    notes: "Year-end family trip",
  });
  assert(breaks.length === 1 && breaks[0].selectedMemberIds[0] === "self-id", "RAAHI-03: Annual break saved with selected member IDs");

  // 2. ACCT-06 Seasonal Alerts & One-Click Unsubscribe DND Sync
  const optedIn = milestone4TestStore.setAlertPrefs(customerId, {
    seasonalNotesOptIn: true,
    windowAlertsOptIn: true,
  });
  assert(optedIn.seasonalNotesOptIn && optedIn.windowAlertsOptIn && !optedIn.dndUnsubscribed, "ACCT-06: Granular opt-in recorded");

  const unsub = milestone4TestStore.unsubscribeByToken(optedIn.unsubscribeToken);
  assert(
    Boolean(unsub?.dndUnsubscribed) && !unsub?.seasonalNotesOptIn && !unsub?.windowAlertsOptIn,
    "ACCT-06: One-click unsubscribe sets dndUnsubscribed=true and clears alert opt-ins"
  );

  // 3. RAAHI-04 Human-in-the-Loop Deal Audit
  let missingQuoteRejected = false;
  try {
    milestone4TestStore.submitDealAudit({
      customerId,
      destinationName: "Bali",
      quoteUrl: "",
      quoteSummary: "",
    });
  } catch {
    missingQuoteRejected = true;
  }
  assert(missingQuoteRejected, "RAAHI-04: Requires quote URL or summary");

  const audit = milestone4TestStore.submitDealAudit({
    customerId,
    destinationName: "Bali",
    quotedPriceText: "₹68,000",
    quoteUrl: "https://example.com/ota-quote",
    quoteSummary: "5N Bali package with flights",
    travelMonth: "June",
    nights: 5,
  });
  assert(audit.status === "pending", "RAAHI-04: New Deal Audit starts in pending state");

  const completed = milestone4TestStore.publishScorecard(audit.id, {
    verdict: "Check Gaps Before Paying",
    missingTransfers: "Airport-to-Ubud private transfer not included",
    hiddenTaxesRisk: "5% TCS and local tourist levy excluded",
    roomTierRisk: "Base lead-in room without breakfast on day 1",
    pacingRisk: "Ubud + Nusa Penida day trip is rushed for seniors",
    designerSummary: "Add 1 night in Ubud and include private transfers.",
    reviewedBy: "Anand (Journey Designer)",
    reviewedAt: new Date().toISOString(),
  });
  assert(completed.status === "completed" && completed.scorecard?.verdict === "Check Gaps Before Paying", "RAAHI-04: Journey Designer scorecard published");

  console.log(`=== R1.6 M4 VERIFICATION PASSED (${checks} assertions) ===`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
