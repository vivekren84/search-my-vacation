import crypto from "crypto";
import { RAAHI_DESTINATION_MATRIX } from "./matrix";
import type {
  AnnualQuarter,
  AnnualVacationBreak,
  CustomerAlertPreferences,
  DealAuditRequestRecord,
  DealAuditScorecard,
} from "./milestone4-types";

export const ANNUAL_QUARTERS: Array<{
  quarter: AnnualQuarter;
  months: string[];
  holidayCue: string;
}> = [
  { quarter: "Q1 (Jan–Mar)", months: ["January", "February", "March"], holidayCue: "Republic Day & Holi long weekends" },
  { quarter: "Q2 (Apr–Jun)", months: ["April", "May", "June"], holidayCue: "Summer school break & Good Friday" },
  { quarter: "Q3 (Jul–Sep)", months: ["July", "August", "September"], holidayCue: "Independence Day, Onam & Ganesh Chaturthi" },
  { quarter: "Q4 (Oct–Dec)", months: ["October", "November", "December"], holidayCue: "Dussehra, Diwali & Year-End break" },
];

export function getPeakDestinationsForMonth(month: string): Array<{ slug: string; name: string; regionLabel: string }> {
  return RAAHI_DESTINATION_MATRIX.filter((d) => d.peakMonths.includes(month)).map((d) => ({
    slug: d.slug,
    name: d.name,
    regionLabel: d.regionLabel,
  }));
}

export function generateUnsubscribeToken(): string {
  return crypto.randomBytes(16).toString("base64url");
}

export function defaultDealScoreForVerdict(verdict: DealAuditScorecard["verdict"]): number {
  if (verdict === "Looks Solid") return 85;
  if (verdict === "Check Gaps Before Paying") return 64;
  return 42;
}

export function sanitizeScorecardForCustomer(scorecard: DealAuditScorecard): DealAuditScorecard {
  const rawScore = Number(scorecard.dealScore);
  const dealScore = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : defaultDealScoreForVerdict(scorecard.verdict);
  const smvBenchmarkLabel = (scorecard.smvBenchmarkLabel || "").trim();

  return {
    verdict: scorecard.verdict,
    dealScore,
    ...(smvBenchmarkLabel ? { smvBenchmarkLabel } : {}),
    missingTransfers: scorecard.missingTransfers.trim(),
    hiddenTaxesRisk: scorecard.hiddenTaxesRisk.trim(),
    roomTierRisk: scorecard.roomTierRisk.trim(),
    pacingRisk: scorecard.pacingRisk.trim(),
    designerSummary: scorecard.designerSummary.trim(),
    reviewedBy: scorecard.reviewedBy.trim() || "SMV Journey Design Desk",
    reviewedAt: scorecard.reviewedAt || new Date().toISOString(),
  };
}

/**
 * Deterministic in-memory store for Milestone 4 TDD verification.
 */
class InMemoryMilestone4Store {
  private annualBreaks = new Map<string, AnnualVacationBreak[]>();
  private alerts = new Map<string, CustomerAlertPreferences>();
  private audits = new Map<string, DealAuditRequestRecord>();

  reset() {
    this.annualBreaks.clear();
    this.alerts.clear();
    this.audits.clear();
  }

  addAnnualBreak(customerId: string, brk: AnnualVacationBreak): AnnualVacationBreak[] {
    const list = this.annualBreaks.get(customerId) ?? [];
    const next = [...list, brk];
    this.annualBreaks.set(customerId, next);
    return next;
  }

  setAlertPrefs(
    customerId: string,
    patch: Partial<Pick<CustomerAlertPreferences, "seasonalNotesOptIn" | "windowAlertsOptIn" | "dndUnsubscribed">>
  ): CustomerAlertPreferences {
    const existing = this.alerts.get(customerId) ?? {
      customerId,
      seasonalNotesOptIn: false,
      windowAlertsOptIn: false,
      dndUnsubscribed: false,
      unsubscribeToken: generateUnsubscribeToken(),
      consentUpdatedAt: new Date().toISOString(),
    };
    const next: CustomerAlertPreferences = {
      ...existing,
      ...patch,
      consentUpdatedAt: new Date().toISOString(),
    };
    if (next.dndUnsubscribed) {
      next.seasonalNotesOptIn = false;
      next.windowAlertsOptIn = false;
    }
    this.alerts.set(customerId, next);
    return next;
  }

  unsubscribeByToken(token: string): CustomerAlertPreferences | null {
    for (const [cid, prefs] of this.alerts.entries()) {
      if (prefs.unsubscribeToken === token) {
        return this.setAlertPrefs(cid, { dndUnsubscribed: true });
      }
    }
    return null;
  }

  submitDealAudit(params: {
    customerId: string;
    destinationName: string;
    quoteUrl: string;
    quoteSummary: string;
    quotedPriceText?: string;
    travelMonth?: string;
    nights?: number;
  }): DealAuditRequestRecord {
    if (!params.destinationName.trim() || (!params.quoteUrl.trim() && !params.quoteSummary.trim())) {
      throw new Error("destination_and_quote_required");
    }
    const now = new Date().toISOString();
    const record: DealAuditRequestRecord = {
      id: crypto.randomUUID(),
      customerId: params.customerId,
      destinationName: params.destinationName.trim(),
      quotedPriceText: params.quotedPriceText?.trim() || "",
      quoteUrl: params.quoteUrl.trim(),
      quoteSummary: params.quoteSummary.trim(),
      travelMonth: params.travelMonth || "December",
      nights: params.nights || 5,
      selectedMemberIds: [],
      status: "pending",
      scorecard: null,
      createdAt: now,
      updatedAt: now,
    };
    this.audits.set(record.id, record);
    return record;
  }

  publishScorecard(auditId: string, scorecard: DealAuditScorecard): DealAuditRequestRecord {
    const existing = this.audits.get(auditId);
    if (!existing) throw new Error("audit_not_found");
    const updated: DealAuditRequestRecord = {
      ...existing,
      status: "completed",
      scorecard: sanitizeScorecardForCustomer(scorecard),
      updatedAt: new Date().toISOString(),
    };
    this.audits.set(auditId, updated);
    return updated;
  }
}

export const milestone4TestStore = new InMemoryMilestone4Store();
