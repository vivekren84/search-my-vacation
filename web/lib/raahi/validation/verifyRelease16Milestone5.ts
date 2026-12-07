import assert from "node:assert/strict";
import crypto from "node:crypto";
import { runRaahiTripFit } from "../engine";
import {
  resolveEffectiveMembership,
  verifyCashfreeWebhookSignature,
} from "../membership-service";
import { buildRetargetingCandidates } from "../../staff-portal/retargeting/service";

console.log("=== STARTING SMV RELEASE 1.6 MILESTONE 5 VERIFICATION SUITE ===");

// 1. RAAHI-02 Two-Bucket Cost Estimator
const results = runRaahiTripFit({
  moods: ["relax", "explore"],
  departureCity: "Chennai",
  travelMonth: "December",
  nights: 5,
  adults: 2,
  children: 0,
  seniors: 0,
});
assert.ok(results.length > 0, "TripFit must return results");
assert.ok(
  results[0].costEstimate.landJourneyInrRange[0] > 0 &&
    results[0].costEstimate.landJourneyInrRange[1] > results[0].costEstimate.landJourneyInrRange[0],
  "Land journey two-bucket range must be positive and ordered"
);
assert.ok(
  results[0].costEstimate.indicativeFlightTrainInrRange[0] > 0 &&
    results[0].costEstimate.outOfPocketBufferInr > 0,
  "Indicative flights and out-of-pocket buffer must be populated"
);

// 2. SUB-01 Membership & Credit Ledger lifecycle
const futureIso = new Date(Date.now() + 60 * 86_400_000).toISOString();
const pastIso = new Date(Date.now() - 2 * 86_400_000).toISOString();

const activeSummary = resolveEffectiveMembership(
  [
    {
      id: "sub-1",
      customer_id: "cust-1",
      tier: "travel_club",
      status: "active",
      amount_inr: 1499,
      deal_audit_quota_total: 3,
      deal_audit_quota_used: 1,
      valid_from: pastIso,
      valid_until: futureIso,
      cashfree_order_id: "ORD-1",
      cashfree_payment_id: "PAY-1",
      gst_invoice_number: "SMV-INV-1",
      created_at: pastIso,
    },
  ],
  [
    {
      id: "cred-1",
      customer_id: "cust-1",
      subscription_id: "sub-1",
      tier: "travel_club",
      credit_amount_inr: 2500,
      min_trip_value_inr: 75000,
      status: "available",
      redeemed_trip_id: null,
      expires_at: futureIso,
      created_at: pastIso,
    },
  ]
);
assert.equal(activeSummary.activeTier.id, "travel_club");
assert.equal(activeSummary.dealAuditsRemaining, 2);
assert.equal(activeSummary.availableCreditsInr, 2500);

const expiredSummary = resolveEffectiveMembership(
  [
    {
      id: "sub-old",
      customer_id: "cust-1",
      tier: "blueprint_pass",
      status: "active",
      amount_inr: 999,
      deal_audit_quota_total: 1,
      deal_audit_quota_used: 0,
      valid_from: pastIso,
      valid_until: pastIso,
      cashfree_order_id: "ORD-OLD",
      cashfree_payment_id: "PAY-OLD",
      gst_invoice_number: "SMV-INV-OLD",
      created_at: pastIso,
    },
  ],
  []
);
assert.equal(expiredSummary.activeTier.id, "explorer_free");
assert.equal(expiredSummary.autoDowngradedFromExpired, true);

// 3. SUB-01 Cashfree Webhook Signature Verification
const rawBody = JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK", data: { order: { order_id: "ORD-1" } } });
const ts = "1733500000";
const secret = "test_secret_key";
const sig = crypto.createHmac("sha256", secret).update(`${ts}${rawBody}`).digest("base64");
assert.equal(verifyCashfreeWebhookSignature({ rawBody, timestamp: ts, signature: sig, secretKey: secret }), true);
assert.equal(verifyCashfreeWebhookSignature({ rawBody, timestamp: ts, signature: "bad", secretKey: secret }), false);

// 4. CRM-RET-01 Retargeting Triggers & DND Exclusion
const nowMs = Date.now();
const daysAgoIso = (days: number) => new Date(nowMs - days * 86_400_000).toISOString();
const candidates = buildRetargetingCandidates({
  trips: [
    {
      id: "t-dormant",
      deal_reference_id: "DDSMV-2025-001",
      destination: "Coorg",
      travel_year: 2025,
      travel_month: "December",
      start_date: daysAgoIso(305).slice(0, 10),
      end_date: daysAgoIso(300).slice(0, 10),
      trip_status: "Complete",
      travel_party_type: "Family",
      created_at: daysAgoIso(310),
      workspace_customers: {
        primary_name: "Ananya Rao",
        primary_mobile: "+919840111222",
        primary_email: "ananya@example.com",
      },
    },
    {
      id: "t-imported-old",
      deal_reference_id: "DDSMV-2024-099",
      destination: "Kashmir",
      travel_year: 2024,
      travel_month: "January",
      start_date: null,
      end_date: null,
      trip_status: "Complete",
      travel_party_type: "Family",
      created_at: daysAgoIso(5),
      workspace_customers: {
        primary_name: "Imported Historical Client",
        primary_mobile: "+919840555666",
        primary_email: "imported@example.com",
      },
    },
    {
      id: "t-dnd",
      deal_reference_id: "DDSMV-2025-002",
      destination: "Goa",
      travel_year: 2025,
      travel_month: "December",
      start_date: daysAgoIso(305).slice(0, 10),
      end_date: daysAgoIso(300).slice(0, 10),
      trip_status: "Complete",
      travel_party_type: "Family",
      created_at: daysAgoIso(310),
      workspace_customers: {
        primary_name: "Unsubscribed User",
        primary_mobile: "+919840999888",
        primary_email: "dnd@example.com",
      },
    },
  ],
  leads: [
    {
      id: "l-old",
      passport_reference: "SMV-TEST1234",
      guest_name: "Karthik",
      mobile_e164: "+919840333444",
      preferred_destinations: [{ canonicalName: "Munnar" }],
      status: "entered-journey-director",
      created_at: daysAgoIso(60),
    },
  ],
  raahiPlans: [],
  outreachMap: new Map(),
  dndPhones: new Set(["9840999888"]),
  dndEmails: new Set(["dnd@example.com"]),
  activeSubscriptionCustomerIds: new Set(),
  nowMs,
});

assert.equal(candidates.length, 3, "Must surface dormant trip, imported 2024 trip, and 45d+ lead while excluding DND client");
assert.equal(candidates[0].retargetingReason, "dormancy_9_14m");
assert.equal(candidates[1].retargetingReason, "dormancy_9_14m");
assert.equal(candidates[2].retargetingReason, "unconverted_45d");

console.log("=== R1.6 M5 VERIFICATION PASSED (10 assertions) ===");
