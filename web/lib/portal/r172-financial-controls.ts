/**
 * Release 1.7.2 Milestone 1 — Financial, TAN-Gated TCS, Vendor Tax Type & Cancellation Engine
 * Pure calculation helpers shared between API routes and JourneyDetailDrawer UI.
 */

export type VendorTaxType =
  | "tour_operator_5_sac_998555"
  | "service_fee_18_sac_998552"
  | "direct_supplier"
  | "foreign_dmc_no_gst";

export const VENDOR_TAX_TYPE_OPTIONS: ReadonlyArray<{
  value: VendorTaxType;
  label: string;
  itcEligibleNote: string;
  nonItcGstRatePct: number;
}> = [
  {
    value: "tour_operator_5_sac_998555",
    label: "Tour Operator Package (5% — SAC 998555)",
    itcEligibleNote: "Potential ITC exception — confirm claim with CA",
    nonItcGstRatePct: 0,
  },
  {
    value: "service_fee_18_sac_998552",
    label: "Service Fee / Commission GST (18% — SAC 998552)",
    itcEligibleNote: "Non-ITC trip cost",
    nonItcGstRatePct: 18,
  },
  {
    value: "direct_supplier",
    label: "Direct Supplier (Hotel / Cab / Airline)",
    itcEligibleNote: "Non-ITC trip cost",
    nonItcGstRatePct: 0,
  },
  {
    value: "foreign_dmc_no_gst",
    label: "Foreign DMC (No Indian GST)",
    itcEligibleNote: "Net FX converted",
    nonItcGstRatePct: 0,
  },
];

export const TAN_REGEX = /^[A-Z]{4}[0-9]{5}[A-Z]$/;

export function validateTanNumber(tan: string | null | undefined): boolean {
  if (!tan) return false;
  return TAN_REGEX.test(tan.trim().toUpperCase());
}

export interface OverseasTcsInput {
  tcsEnabled: boolean;
  tripType: string | null | undefined;
  grossPackageValue: number;
  hasValidPayerPan: boolean;
}

export interface OverseasTcsResult {
  tcsRate: number;
  tcsAmount: number;
  reason: string;
}

/**
 * MH-03 Part A: Strict TAN-gated 2% Overseas TCS (5% without PAN under Sec 397(2)).
 * Never applies when tcsEnabled is false or tripType is not International.
 */
export function computeOverseasTcs(input: OverseasTcsInput): OverseasTcsResult {
  if (!input.tcsEnabled) {
    return { tcsRate: 0, tcsAmount: 0, reason: "TCS master toggle OFF (pending TAN activation)" };
  }
  if ((input.tripType || "").toLowerCase() !== "international") {
    return { tcsRate: 0, tcsAmount: 0, reason: "Domestic trip — Overseas TCS not applicable" };
  }
  const value = Math.max(0, Number(input.grossPackageValue || 0));
  const tcsRate = input.hasValidPayerPan ? 2 : 5;
  const tcsAmount = Math.round((value * tcsRate) / 100);
  return {
    tcsRate,
    tcsAmount,
    reason: input.hasValidPayerPan
      ? "2% Overseas TCS (Lead Payer PAN provided)"
      : "5% Overseas TCS (No PAN — Sec 397(2))",
  };
}

export interface TripPnLResult {
  quotedRevenue: number;
  liveRevenue: number;
  collectedRevenue: number;
  quotedCost: number;
  liveBookingsCost: number;
  actualPayoutsCost: number;
  nonItcGstCost: number;
  effectiveLiveCost: number;
  projectedMarginInr: number;
  projectedMarginPct: number;
  realizedMarginInr: number;
  realizedMarginPct: number;
  revenueVarianceInr: number;
  costVarianceInr: number;
  marginVarianceInr: number;
  isBelowThreshold: boolean;
  minMarginAlertPct: number;
}

export function computeTripPnL(params: {
  trip: {
    quote_price?: number | null;
    total_selling_price?: number | null;
    net_cost?: number | null;
    actual_cost?: number | null;
    amount_paid?: number | null;
  };
  bookings: Array<{
    total_cost?: number | null;
    cost_inr?: number | null;
    vendor_tax_type?: string | null;
    booking_status?: string | null;
  }>;
  payouts: Array<{
    amount_inr?: number | null;
    payout_status?: string | null;
  }>;
  payments: Array<{
    amount?: number | null;
    payment_status?: string | null;
  }>;
  minMarginAlertPct?: number;
}): TripPnLResult {
  const { trip, bookings, payouts, payments, minMarginAlertPct = 12 } = params;

  const quotedRevenue = Number(trip.quote_price || trip.total_selling_price || 0);
  const liveRevenue = Number(trip.total_selling_price || trip.quote_price || 0);
  const collectedFromPayments = payments
    .filter((p) => (p.payment_status || "Recorded") !== "Reversed")
    .reduce((sum, p) => sum + Number(p.amount || 0), 0);
  const collectedRevenue =
    collectedFromPayments > 0 ? collectedFromPayments : Number(trip.amount_paid || 0);

  const quotedCost = Number(trip.net_cost || 0);

  const activeBookings = bookings.filter((b) => b.booking_status !== "Cancelled");
  const liveBookingsCost = activeBookings.reduce(
    (sum, b) => sum + Number(b.total_cost ?? b.cost_inr ?? 0),
    0
  );

  // Non-ITC GST adjustment for service fee / commission lines where GST is an explicit cost
  const nonItcGstCost = activeBookings.reduce((sum, b) => {
    const base = Number(b.total_cost ?? b.cost_inr ?? 0);
    if (b.vendor_tax_type === "service_fee_18_sac_998552") {
      return sum + Math.round(base * 0.18);
    }
    return sum;
  }, 0);

  const actualPayoutsCost = payouts
    .filter((p) => p.payout_status === "Paid")
    .reduce((sum, p) => sum + Number(p.amount_inr || 0), 0);

  const baselineLiveCost =
    liveBookingsCost > 0
      ? liveBookingsCost
      : Number(trip.actual_cost || 0) > 0
        ? Number(trip.actual_cost || 0)
        : actualPayoutsCost;

  const effectiveLiveCost = baselineLiveCost + nonItcGstCost;

  const projectedMarginInr = quotedRevenue - quotedCost;
  const projectedMarginPct = quotedRevenue > 0 ? (projectedMarginInr / quotedRevenue) * 100 : 0;

  const realizedMarginInr = liveRevenue - effectiveLiveCost;
  const realizedMarginPct = liveRevenue > 0 ? (realizedMarginInr / liveRevenue) * 100 : 0;

  return {
    quotedRevenue,
    liveRevenue,
    collectedRevenue,
    quotedCost,
    liveBookingsCost,
    actualPayoutsCost,
    nonItcGstCost,
    effectiveLiveCost,
    projectedMarginInr,
    projectedMarginPct,
    realizedMarginInr,
    realizedMarginPct,
    revenueVarianceInr: liveRevenue - quotedRevenue,
    costVarianceInr: effectiveLiveCost - quotedCost,
    marginVarianceInr: realizedMarginInr - projectedMarginInr,
    isBelowThreshold: liveRevenue > 0 && realizedMarginPct < minMarginAlertPct,
    minMarginAlertPct,
  };
}

export interface CancellationSlab {
  id: string;
  label: string;
  minDays: number;
  maxDays: number | null;
  defaultFeePct: number;
}

export const DEFAULT_CANCELLATION_SLABS: readonly CancellationSlab[] = [
  { id: "gt_30", label: "> 30 days before departure (10%)", minDays: 31, maxDays: null, defaultFeePct: 10 },
  { id: "15_to_30", label: "15–30 days before departure (50%)", minDays: 15, maxDays: 30, defaultFeePct: 50 },
  { id: "lt_15", label: "< 15 days before departure (100%)", minDays: 0, maxDays: 14, defaultFeePct: 100 },
];

export function calculateCancellationMath(input: {
  grossBookingValue: number;
  departureDate?: string | null;
  cancellationDate?: string | null;
  vendorRecoverable: number;
  vendorPenalty: number;
  smvCancellationFee: number;
  gstRatePct?: number;
}) {
  const gross = Math.max(0, Number(input.grossBookingValue || 0));
  const vendorRecoverable = Math.max(0, Number(input.vendorRecoverable || 0));
  const vendorPenalty = Math.max(0, Number(input.vendorPenalty || 0));
  const smvFee = Math.max(0, Number(input.smvCancellationFee || 0));
  const gstRatePct = input.gstRatePct ?? 18;

  let daysBeforeDeparture: number | null = null;
  if (input.departureDate) {
    const dep = new Date(`${input.departureDate.slice(0, 10)}T00:00:00Z`).getTime();
    const cancel = input.cancellationDate
      ? new Date(`${input.cancellationDate.slice(0, 10)}T00:00:00Z`).getTime()
      : Date.now();
    if (!Number.isNaN(dep) && !Number.isNaN(cancel)) {
      daysBeforeDeparture = Math.round((dep - cancel) / 86_400_000);
    }
  }

  let matchedSlab = DEFAULT_CANCELLATION_SLABS[2];
  if (daysBeforeDeparture !== null) {
    if (daysBeforeDeparture > 30) matchedSlab = DEFAULT_CANCELLATION_SLABS[0];
    else if (daysBeforeDeparture >= 15) matchedSlab = DEFAULT_CANCELLATION_SLABS[1];
    else matchedSlab = DEFAULT_CANCELLATION_SLABS[2];
  }

  const gstAmount = Math.round((smvFee * gstRatePct) / 100);
  const netRefundAmount = Math.max(0, vendorRecoverable - smvFee - gstAmount);

  return {
    grossBookingValue: gross,
    daysBeforeDeparture,
    matchedSlab,
    vendorRecoverable,
    vendorPenalty,
    smvCancellationFee: smvFee,
    gstAmount,
    netRefundAmount,
  };
}
