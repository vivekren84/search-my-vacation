export type AnnualQuarter = "Q1 (Jan–Mar)" | "Q2 (Apr–Jun)" | "Q3 (Jul–Sep)" | "Q4 (Oct–Dec)";

export interface AnnualVacationBreak {
  id: string;
  quarter: AnnualQuarter;
  month: string;
  breakType: "Long Weekend" | "School Break" | "Annual Milestone" | "Festive Break";
  nights: number;
  destinationSlug: string;
  destinationName: string;
  selectedMemberIds: string[];
  notes: string;
}

export interface AnnualVacationPlan {
  id: string;
  customerId: string;
  planYear: number;
  title: string;
  breaks: AnnualVacationBreak[];
  sharedWithDesigner: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerAlertPreferences {
  customerId: string;
  seasonalNotesOptIn: boolean;
  windowAlertsOptIn: boolean;
  dndUnsubscribed: boolean;
  unsubscribeToken: string;
  consentUpdatedAt: string;
}

export type DealAuditStatus = "pending" | "in_review" | "completed";

export interface DealAuditScorecard {
  verdict: "Looks Solid" | "Check Gaps Before Paying" | "High Hidden-Cost / Pacing Risk";
  dealScore?: number;
  smvBenchmarkLabel?: string;
  missingTransfers: string;
  hiddenTaxesRisk: string;
  roomTierRisk: string;
  pacingRisk: string;
  designerSummary: string;
  reviewedBy: string;
  reviewedAt: string;
}

export interface DealAuditRequestRecord {
  id: string;
  customerId: string;
  customerName?: string;
  customerEmail?: string;
  destinationName: string;
  quotedPriceText: string;
  quoteUrl: string;
  quoteSummary: string;
  travelMonth: string;
  nights: number;
  selectedMemberIds: string[];
  status: DealAuditStatus;
  scorecard: DealAuditScorecard | null;
  createdAt: string;
  updatedAt: string;
}
