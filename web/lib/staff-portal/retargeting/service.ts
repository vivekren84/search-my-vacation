import { RAAHI_MONTHS } from "../../../config/raahi.config";
import { RAAHI_DESTINATION_MATRIX } from "../../raahi/matrix";
import type {
  RetargetingCandidate,
  RetargetingOutreachRecord,
  RetargetingReason,
  RetargetingSegmentTag,
} from "./types";

export interface TripRetargetingSourceRow {
  id: string;
  deal_reference_id: string;
  destination: string;
  travel_year: number;
  travel_month: string | null;
  start_date: string | null;
  end_date: string | null;
  trip_status: string;
  travel_party_type: string | null;
  created_at: string;
  workspace_customers?: {
    primary_name: string;
    primary_mobile: string | null;
    primary_email: string | null;
  } | null;
}

export interface LeadRetargetingSourceRow {
  id: string;
  passport_reference: string;
  guest_name: string;
  mobile_e164: string | null;
  preferred_destinations: Array<{ canonicalName?: string }> | null;
  status: string;
  created_at: string;
}

export interface RaahiPlanRetargetingSourceRow {
  id: string;
  customer_id: string;
  selected_destination_name: string | null;
  travel_month: string;
  created_at: string;
  customer_accounts?: {
    full_name: string;
    mobile_e164: string | null;
    email: string | null;
  } | null;
}

const REASON_LABELS: Record<RetargetingReason, string> = {
  dormancy_9_14m: "9m+ Dormancy Window",
  anniversary_milestone: "1-Year Trip Anniversary Milestone",
  seasonal_match: "Upcoming Peak Seasonal Match (60–90d)",
  unconverted_45d: "Unconverted High-Intent Enquiry (45d+)",
};

function resolveTripReferenceDate(trip: TripRetargetingSourceRow): string {
  if (trip.end_date) return trip.end_date;
  if (trip.start_date) return trip.start_date;
  if (Number.isFinite(trip.travel_year) && trip.travel_year >= 2015) {
    const monthIdx = trip.travel_month
      ? RAAHI_MONTHS.findIndex((m) =>
          m.toLowerCase().startsWith(trip.travel_month!.trim().toLowerCase().slice(0, 3))
        )
      : -1;
    const monthNumber = monthIdx >= 0 ? monthIdx + 1 : 6;
    return `${trip.travel_year}-${String(monthNumber).padStart(2, "0")}-15`;
  }
  return trip.created_at;
}

function daysBetween(fromIso: string, nowMs: number): number {
  const ts = Date.parse(fromIso);
  if (!Number.isFinite(ts)) return -1;
  return Math.floor((nowMs - ts) / 86_400_000);
}

function normalizePhoneForLookup(phone: string | null | undefined): string {
  if (!phone) return "";
  return phone.replace(/\D/g, "").slice(-10);
}

function upcomingPeakMatch(nowMs: number, destination: string): boolean {
  const futureDate = new Date(nowMs + 75 * 86_400_000);
  const targetMonth = RAAHI_MONTHS[futureDate.getMonth()];
  const match = RAAHI_DESTINATION_MATRIX.find(
    (d) =>
      d.name.toLowerCase() === destination.trim().toLowerCase() ||
      destination.toLowerCase().includes(d.name.toLowerCase())
  );
  return Boolean(match && match.peakMonths.includes(targetMonth));
}

export function buildRetargetingCandidates(params: {
  trips: TripRetargetingSourceRow[];
  leads: LeadRetargetingSourceRow[];
  raahiPlans: RaahiPlanRetargetingSourceRow[];
  outreachMap: Map<string, RetargetingOutreachRecord>;
  dndPhones: Set<string>;
  dndEmails: Set<string>;
  activeSubscriptionCustomerIds: Set<string>;
  nowMs?: number;
  includeDoNotContact?: boolean;
}): RetargetingCandidate[] {
  const nowMs = params.nowMs ?? Date.now();
  const candidates: RetargetingCandidate[] = [];
  const seenPhonesOrEmails = new Set<string>();

  const isDnd = (mobile: string | null, email: string | null, outreach?: RetargetingOutreachRecord) => {
    const phoneKey = normalizePhoneForLookup(mobile);
    const emailKey = email?.trim().toLowerCase() ?? "";
    if (phoneKey && params.dndPhones.has(phoneKey)) return true;
    if (emailKey && params.dndEmails.has(emailKey)) return true;
    if (!params.includeDoNotContact && outreach?.status === "do_not_contact") return true;
    return false;
  };

  // 1. Completed CRM trips: Dormancy (270d+), Anniversary (~335-395d), Seasonal Match
  for (const trip of params.trips) {
    if (trip.trip_status !== "Complete") continue;
    const customer = trip.workspace_customers;
    if (!customer) continue;
    const refDate = resolveTripReferenceDate(trip);
    const ageDays = daysBetween(refDate, nowMs);
    if (ageDays < 0) continue;

    let reason: RetargetingReason | null = null;
    if (ageDays >= 335 && ageDays <= 395) {
      reason = "anniversary_milestone";
    } else if (ageDays >= 270) {
      reason = "dormancy_9_14m";
    } else if (ageDays >= 90 && upcomingPeakMatch(nowMs, trip.destination)) {
      reason = "seasonal_match";
    }
    if (!reason) continue;

    const clientKey = `trip:${trip.id}`;
    const outreach = params.outreachMap.get(clientKey);
    if (isDnd(customer.primary_mobile, customer.primary_email, outreach)) continue;

    const dedupeKey =
      normalizePhoneForLookup(customer.primary_mobile) ||
      customer.primary_email?.toLowerCase() ||
      clientKey;
    if (seenPhonesOrEmails.has(dedupeKey)) continue;
    seenPhonesOrEmails.add(dedupeKey);

    candidates.push({
      clientKey,
      customerName: customer.primary_name,
      mobileE164: customer.primary_mobile,
      email: customer.primary_email,
      segmentTag: "Repeat Traveller",
      retargetingReason: reason,
      retargetingReasonLabel: REASON_LABELS[reason],
      lastDestination: trip.destination,
      lastTravelWindow: trip.travel_month
        ? `${trip.travel_month} ${trip.travel_year}`
        : String(trip.travel_year),
      dealReferenceId: trip.deal_reference_id,
      status: outreach?.status ?? "pending",
      snoozedUntil: outreach?.snoozed_until ?? null,
      lastOutreachChannel: outreach?.last_outreach_channel ?? null,
      lastOutreachBy: outreach?.last_outreach_by ?? null,
      lastOutreachAt: outreach?.last_outreach_at ?? null,
      notes: outreach?.notes ?? "",
    });
  }

  // 2. Unconverted Raahi Plans older than 45 days
  for (const plan of params.raahiPlans) {
    const ageDays = daysBetween(plan.created_at, nowMs);
    if (ageDays < 45) continue;
    const acct = plan.customer_accounts;
    if (!acct) continue;

    const clientKey = `raahi:${plan.id}`;
    const outreach = params.outreachMap.get(clientKey);
    if (isDnd(acct.mobile_e164, acct.email, outreach)) continue;

    const dedupeKey =
      normalizePhoneForLookup(acct.mobile_e164) || acct.email?.toLowerCase() || clientKey;
    if (seenPhonesOrEmails.has(dedupeKey)) continue;
    seenPhonesOrEmails.add(dedupeKey);

    const segmentTag: RetargetingSegmentTag = params.activeSubscriptionCustomerIds.has(
      plan.customer_id
    )
      ? "Raahi Pass/Club"
      : "Past Enquiry";

    candidates.push({
      clientKey,
      customerName: acct.full_name || "Raahi Explorer",
      mobileE164: acct.mobile_e164,
      email: acct.email,
      segmentTag,
      retargetingReason: "unconverted_45d",
      retargetingReasonLabel: REASON_LABELS.unconverted_45d,
      lastDestination: plan.selected_destination_name || "Custom Shortlist",
      lastTravelWindow: plan.travel_month || "Flexible",
      dealReferenceId: null,
      status: outreach?.status ?? "pending",
      snoozedUntil: outreach?.snoozed_until ?? null,
      lastOutreachChannel: outreach?.last_outreach_channel ?? null,
      lastOutreachBy: outreach?.last_outreach_by ?? null,
      lastOutreachAt: outreach?.last_outreach_at ?? null,
      notes: outreach?.notes ?? "",
    });
  }

  // 3. Unconverted Journey Passports older than 45 days
  for (const lead of params.leads) {
    const ageDays = daysBetween(lead.created_at, nowMs);
    if (ageDays < 45) continue;
    if (lead.status === "converted" || lead.status === "booked") continue;

    const clientKey = `lead:${lead.id}`;
    const outreach = params.outreachMap.get(clientKey);
    if (isDnd(lead.mobile_e164, null, outreach)) continue;

    const dedupeKey = normalizePhoneForLookup(lead.mobile_e164) || clientKey;
    if (seenPhonesOrEmails.has(dedupeKey)) continue;
    seenPhonesOrEmails.add(dedupeKey);

    const destName =
      lead.preferred_destinations?.[0]?.canonicalName || "Curated Escape";

    candidates.push({
      clientKey,
      customerName: lead.guest_name,
      mobileE164: lead.mobile_e164,
      email: null,
      segmentTag: "Past Enquiry",
      retargetingReason: "unconverted_45d",
      retargetingReasonLabel: REASON_LABELS.unconverted_45d,
      lastDestination: destName,
      lastTravelWindow: new Date(lead.created_at).toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
      }),
      dealReferenceId: lead.passport_reference,
      status: outreach?.status ?? "pending",
      snoozedUntil: outreach?.snoozed_until ?? null,
      lastOutreachChannel: outreach?.last_outreach_channel ?? null,
      lastOutreachBy: outreach?.last_outreach_by ?? null,
      lastOutreachAt: outreach?.last_outreach_at ?? null,
      notes: outreach?.notes ?? "",
    });
  }

  return candidates;
}

export function buildWhatsAppRetargetingUrl(
  mobileE164: string,
  customerName: string,
  destination: string
): string {
  const digits = mobileE164.replace(/\D/g, "");
  const message = `Hi ${customerName}, greetings from Search My Vacation! Thinking back to your ${destination} plans — if you're considering another thoughtfully paced getaway this season, we'd love to share a few fresh seasonal ideas whenever you're ready.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
