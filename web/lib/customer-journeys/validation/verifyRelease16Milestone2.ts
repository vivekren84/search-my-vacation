/**
 * Automated Verification Suite for SMV Release 1.6 Milestone 2
 * Covers ACCT-02 (Wishlist + guest merge), ACCT-03, PO-04 (Family Decision Board),
 * and Named Family Roster with Self-selected-by-default per-trip checkboxes.
 */
import {
  computePartyMixFromMembers,
  customerJourneysTestStore,
  getDefaultSelectedMemberIds,
} from "../service";

let checks = 0;
function assert(condition: boolean, message: string) {
  if (!condition) {
    throw new Error(`[R1.6 M2 Verification FAILED] ${message}`);
  }
  checks++;
}

async function run() {
  console.log("=== STARTING SMV RELEASE 1.6 MILESTONE 2 VERIFICATION SUITE ===");
  customerJourneysTestStore.reset();
  const customerId = "cust-r16-m2";

  // 1. ACCT-02: Guest-to-authenticated wishlist merge (idempotent)
  customerJourneysTestStore.addWishlist(customerId, {
    destinationSlug: "kerala",
    destinationName: "Kerala",
    regionLabel: "India",
    imageUrl: "/images/kerala.webp",
  });
  const merged = customerJourneysTestStore.mergeGuestWishlist(customerId, [
    { destinationSlug: "kerala", destinationName: "Kerala", regionLabel: "India", imageUrl: "/images/kerala.webp" },
    { destinationSlug: "vietnam", destinationName: "Vietnam", regionLabel: "Vietnam", imageUrl: "/images/vietnam.webp" },
  ]);
  assert(merged.length === 2, "ACCT-02: Guest wishlist merges without duplicating existing destinations");

  // 2. Named Family Roster: unlimited members, ONLY Self selected by default
  const primarySelf = customerJourneysTestStore.ensurePrimarySelfMember(customerId, "Asha Traveller");
  const spouse = customerJourneysTestStore.addFamilyMember({
    customerId,
    fullName: "Karthik",
    relation: "Spouse",
    ageGroup: "Adult",
  });
  const parent = customerJourneysTestStore.addFamilyMember({
    customerId,
    fullName: "Lakshmi Amma",
    relation: "Parent",
    ageGroup: "Senior",
  });
  const child = customerJourneysTestStore.addFamilyMember({
    customerId,
    fullName: "Ananya",
    relation: "Child",
    ageGroup: "Child",
  });

  const roster = customerJourneysTestStore.getFamilyMembers(customerId);
  assert(roster.length === 4, "Family Roster supports adding unlimited named family members");

  const defaultIds = getDefaultSelectedMemberIds(roster);
  assert(
    defaultIds.length === 1 && defaultIds[0] === primarySelf.id,
    "Only client primary Self is selected by default for new trips/boards"
  );

  // Per-trip checkbox selection (e.g. Couple trip vs Multi-Gen trip)
  const coupleMix = computePartyMixFromMembers(roster, [primarySelf.id, spouse.id]);
  assert(
    coupleMix.adults === 2 && coupleMix.children === 0 && coupleMix.seniors === 0,
    "Per-trip checkbox selection computes Couple mix accurately"
  );

  const multiGenMix = computePartyMixFromMembers(roster, [primarySelf.id, spouse.id, parent.id, child.id]);
  assert(
    multiGenMix.adults === 2 && multiGenMix.children === 1 && multiGenMix.seniors === 1,
    "Per-trip checkbox selection computes Multi-Gen mix accurately"
  );

  // 3. PO-04: Family Decision Board (2-3 destinations + WhatsApp shareable voting)
  let invalidBoardRejected = false;
  try {
    customerJourneysTestStore.createBoard({
      customerId,
      title: "Too Small",
      items: [{ slug: "kerala", name: "Kerala", regionLabel: "India", imageUrl: "" }],
    });
  } catch {
    invalidBoardRejected = true;
  }
  assert(invalidBoardRejected, "PO-04: Board requires 2-3 destinations");

  const board = customerJourneysTestStore.createBoard({
    customerId,
    title: "December Family Break",
    items: [
      { slug: "kerala", name: "Kerala", regionLabel: "India", imageUrl: "" },
      { slug: "vietnam", name: "Vietnam", regionLabel: "Vietnam", imageUrl: "" },
    ],
  });
  assert(
    board.selectedMemberIds.length === 1 && board.selectedMemberIds[0] === primarySelf.id,
    "PO-04: New board defaults selectedMemberIds to client Self only"
  );

  const votes1 = customerJourneysTestStore.voteOnBoard({
    shareToken: board.shareToken,
    destinationSlug: "kerala",
    voterName: "Lakshmi Amma",
    voterSessionKey: "sess-amma",
    reaction: "love",
    comment: "Backwaters look relaxing!",
  });
  const votes2 = customerJourneysTestStore.voteOnBoard({
    shareToken: board.shareToken,
    destinationSlug: "kerala",
    voterName: "Lakshmi Amma",
    voterSessionKey: "sess-amma",
    reaction: "maybe",
    comment: "Updated vote",
  });
  assert(votes1.length === 1 && votes2.length === 1 && votes2[0].reaction === "maybe", "PO-04: Duplicate vote from same session updates cleanly without inflating count");

  console.log(`=== R1.6 M2 VERIFICATION PASSED (${checks} assertions) ===`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
