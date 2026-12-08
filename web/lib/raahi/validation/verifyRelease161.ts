import assert from "node:assert/strict";
import { STAY_CATEGORY_OPTIONS, TRAVEL_MONTH_OPTIONS } from "../../../config/raahi.config";
import { MEMBERSHIP_TIER_RANK, RAAHI_MEMBERSHIP_TIERS } from "../../../config/raahi-membership.config";
import { resolveEffectiveMembership } from "../membership-service";
import { sanitizeScorecardForCustomer } from "../milestone4-service";

console.log("=== STARTING SMV RELEASE 1.6.1 VERIFICATION SUITE ===");

// 1. R161-01 Stay Category Options
assert.equal(STAY_CATEGORY_OPTIONS.length, 5);
assert.ok(STAY_CATEGORY_OPTIONS.includes("4-Star Premier"));
assert.ok(STAY_CATEGORY_OPTIONS.includes("Boutique / Heritage Retreats"));

// 2. R161-03 Consumer Naming Alignment
assert.equal(RAAHI_MEMBERSHIP_TIERS.explorer_free.name, "Raahi Explorer");
assert.equal(RAAHI_MEMBERSHIP_TIERS.blueprint_pass.name, "Raahi Trip Pass");
assert.equal(RAAHI_MEMBERSHIP_TIERS.travel_club.name, "Raahi Travel Club");

// 3. R161-03 Paid Compare Deals Quota Gating
const freeSummary = resolveEffectiveMembership([], []);
assert.equal(freeSummary.dealAuditsRemaining, 0, "Free Raahi Explorer must have 0 Compare Deals quota");

const futureIso = new Date(Date.now() + 30 * 86_400_000).toISOString();
const passSummary = resolveEffectiveMembership(
  [
    {
      id: "sub-pass",
      customer_id: "cust-1",
      tier: "blueprint_pass",
      status: "active",
      amount_inr: 999,
      deal_audit_quota_total: 1,
      deal_audit_quota_used: 0,
      valid_from: new Date().toISOString(),
      valid_until: futureIso,
      cashfree_order_id: "ORD-PASS",
      cashfree_payment_id: "PAY-PASS",
      gst_invoice_number: "SMV-INV-PASS",
      created_at: new Date().toISOString(),
    },
  ],
  []
);
assert.equal(passSummary.dealAuditsRemaining, 1, "Active Raahi Trip Pass must grant 1 Compare Deals quota");

// 4. R161-04 Standardized Travel Month Dropdown Options
assert.equal(TRAVEL_MONTH_OPTIONS.length, 13);
assert.equal(TRAVEL_MONTH_OPTIONS[0], "January");
assert.equal(TRAVEL_MONTH_OPTIONS[12], "Flexible / Not Decided Yet");

// 5. Tier Upgrade Hierarchy & Compare Deals Indicative Score
assert.ok(MEMBERSHIP_TIER_RANK.travel_club > MEMBERSHIP_TIER_RANK.blueprint_pass);
assert.ok(MEMBERSHIP_TIER_RANK.blueprint_pass > MEMBERSHIP_TIER_RANK.explorer_free);

const scorecard = sanitizeScorecardForCustomer({
  verdict: "High Hidden-Cost / Pacing Risk",
  dealScore: 48,
  smvBenchmarkLabel: "₹62,000 – ₹74,000 (All-In Land)",
  missingTransfers: "No airport pickup",
  hiddenTaxesRisk: "5% GST missing",
  roomTierRisk: "Base room only",
  pacingRisk: "Too rushed",
  designerSummary: "3N is too short for Andaman.",
  reviewedBy: "SMV Desk",
  reviewedAt: new Date().toISOString(),
});
assert.equal(scorecard.dealScore, 48);
assert.equal(scorecard.smvBenchmarkLabel, "₹62,000 – ₹74,000 (All-In Land)");

console.log("=== R1.6.1 VERIFICATION PASSED (11 assertions) ===");
