/**
 * Release 1.7.2 Milestone 2 — MH-01 (Intl Passport & Visa Guard) & MH-05 (DPDP Rules 2025)
 * Pure helpers with strict Domestic-trip exclusion for MH-01.
 */

export const VISA_STATUS_STAGES = [
  "Not Started",
  "Docs Collected",
  "Submitted",
  "Approved",
  "Rejected",
] as const;

export type VisaStatusStage = (typeof VISA_STATUS_STAGES)[number];

export function isInternationalTrip(tripType: string | null | undefined): boolean {
  return (tripType || "").trim().toLowerCase() === "international";
}

export interface PassportValidityCheckResult {
  applies: boolean;
  status: "not_applicable" | "missing_expiry" | "expired" | "within_180_days" | "valid";
  daysPastReturn: number | null;
  message: string | null;
}

/**
 * MH-01: Strictly International trips only.
 * Compares passport expiry date against trip RETURN date (must have >= 180 days validity after return).
 * Never returns warnings or alerts on Domestic trips.
 */
export function checkPassportSixMonthRule(params: {
  tripType: string | null | undefined;
  passportExpiryDate: string | null | undefined;
  tripReturnDate: string | null | undefined;
}): PassportValidityCheckResult {
  if (!isInternationalTrip(params.tripType)) {
    return { applies: false, status: "not_applicable", daysPastReturn: null, message: null };
  }
  if (!params.passportExpiryDate) {
    return {
      applies: true,
      status: "missing_expiry",
      daysPastReturn: null,
      message: "Passport expiry date missing for International trip.",
    };
  }
  const referenceIso = (params.tripReturnDate || new Date().toISOString()).slice(0, 10);
  const expiryMs = Date.parse(`${params.passportExpiryDate.slice(0, 10)}T00:00:00Z`);
  const returnMs = Date.parse(`${referenceIso}T00:00:00Z`);
  if (Number.isNaN(expiryMs) || Number.isNaN(returnMs)) {
    return {
      applies: true,
      status: "missing_expiry",
      daysPastReturn: null,
      message: "Invalid passport expiry or return date.",
    };
  }

  const daysPastReturn = Math.round((expiryMs - returnMs) / 86_400_000);
  if (daysPastReturn < 0) {
    return {
      applies: true,
      status: "expired",
      daysPastReturn,
      message: `Passport expired before trip return date (${referenceIso}).`,
    };
  }
  if (daysPastReturn < 180) {
    return {
      applies: true,
      status: "within_180_days",
      daysPastReturn,
      message: `Passport has only ${daysPastReturn} days validity after return date (${referenceIso}) — < 180 days required.`,
    };
  }
  return {
    applies: true,
    status: "valid",
    daysPastReturn,
    message: null,
  };
}

export function maskAadhaarFirst8(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  const last4 = digits.slice(-4) || raw.slice(-4);
  return `XXXX-XXXX-${last4}`;
}

export function computeDsrSlaDaysRemaining(slaDueAt: string | null | undefined, nowMs = Date.now()): number {
  if (!slaDueAt) return 90;
  const dueMs = Date.parse(slaDueAt);
  if (Number.isNaN(dueMs)) return 90;
  return Math.max(0, Math.ceil((dueMs - nowMs) / 86_400_000));
}
