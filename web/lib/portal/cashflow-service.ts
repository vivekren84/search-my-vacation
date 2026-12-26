export interface FyWindow {
  fyCode: string;
  label: string;
  startIso: string;
  endIso: string;
  nextFyCode: string;
}

export function getDefaultFyCode(): string {
  const istNow = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const year = Number(istNow.slice(0, 4));
  const month = Number(istNow.slice(5, 7));
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  return `FY${startYear}-${endShort}`;
}

export function parseFyWindow(rawFy?: string | null): FyWindow {
  const cleaned = (rawFy || "").trim().toUpperCase();
  const m = /^FY(\d{4})-(\d{2})$/.exec(cleaned);
  const startYear = m ? Number(m[1]) : Number(getDefaultFyCode().slice(2, 6));
  const endYear = startYear + 1;
  const endShort = String(endYear % 100).padStart(2, "0");
  const nextEndShort = String((endYear + 1) % 100).padStart(2, "0");
  return {
    fyCode: `FY${startYear}-${endShort}`,
    label: `FY ${startYear}–${endShort}`,
    startIso: `${startYear}-04-01`,
    endIso: `${endYear}-03-31`,
    nextFyCode: `FY${endYear}-${nextEndShort}`,
  };
}

export function getAvailableFyOptions(): FyWindow[] {
  const current = parseFyWindow(getDefaultFyCode());
  const curStart = Number(current.fyCode.slice(2, 6));
  return [curStart - 1, curStart, curStart + 1, curStart + 2].map((y) => {
    const endShort = String((y + 1) % 100).padStart(2, "0");
    return parseFyWindow(`FY${y}-${endShort}`);
  });
}

export type CashflowTripBucket = "committed" | "pipeline" | "excluded";

export function classifyCashflowTripStage(
  dealStage?: string | null,
  tripStatus?: string | null,
  paymentStatus?: string | null
): {
  bucket: CashflowTripBucket;
  displayStage: "Booked/Won" | "Active" | "Completed" | "Pipeline" | "Excluded";
} {
  const ds = (dealStage || "").trim().toLowerCase();
  const ts = (tripStatus || "").trim().toLowerCase();
  const ps = (paymentStatus || "").trim().toLowerCase();

  if (ds === "lost" || ds === "cancelled" || ds === "canceled" || ds === "on hold" || ts.includes("cancel") || ts === "lost") {
    return { bucket: "excluded", displayStage: "Excluded" };
  }
  if (ds === "completed" || ds === "complete" || ts.includes("complete") || ts.includes("returned")) {
    return { bucket: "committed", displayStage: "Completed" };
  }
  if (
    ds === "in travel" ||
    ds === "in travel / active" ||
    ts === "in progress" ||
    ts.includes("in travel") ||
    ts.includes("active") ||
    ts.includes("on tour")
  ) {
    return { bucket: "committed", displayStage: "Active" };
  }
  if (
    ds.includes("book") ||
    ds.includes("won") ||
    ds.includes("deposit") ||
    ps.includes("advance") ||
    ps.includes("paid") ||
    ps.includes("won") ||
    ts.includes("confirmed") ||
    ts.includes("booked")
  ) {
    return { bucket: "committed", displayStage: "Booked/Won" };
  }
  if (
    ds === "enquiry" ||
    ds.includes("progress") ||
    ds.includes("proposal") ||
    ds.includes("quote") ||
    ds.includes("plan") ||
    ds.includes("discussion") ||
    ts.includes("quote")
  ) {
    return { bucket: "pipeline", displayStage: "Pipeline" };
  }
  return { bucket: "excluded", displayStage: "Excluded" };
}

/**
 * Pipeline Forecast rule: include 100% of full estimated profit when booking_probability >= 60%,
 * otherwise 0 (not guaranteed until >= 60%).
 */
export function computePipelineProjectedNet(
  quotePriceInr: number,
  actualCostInr: number,
  bookingProbability: number
): number {
  if (Number(bookingProbability || 0) < 60) return 0;
  return Math.max(0, Math.round((Number(quotePriceInr || 0) - Number(actualCostInr || 0)) * 100) / 100);
}

export function isTripInFy(startDate: string | null | undefined, createdAt: string | null | undefined, fy: FyWindow): boolean {
  const basis = startDate && /^\d{4}-\d{2}-\d{2}/.test(startDate)
    ? startDate.slice(0, 10)
    : createdAt && /^\d{4}-\d{2}-\d{2}/.test(createdAt)
      ? createdAt.slice(0, 10)
      : "";
  if (!basis) return false;
  return basis >= fy.startIso && basis <= fy.endIso;
}

export interface CashflowKpiInput {
  effectiveBankBalanceInr: number;
  confirmedClientDueInr: number;
  confirmedVendorDueInr: number;
  confirmedVendorForexCoveredInr?: number;
  pendingOutputGstInr: number;
  totalForeseenExpensesInr: number;
  pipelineEstimatedNetInr: number;
}

export function computeCashflowKpis(input: CashflowKpiInput) {
  const forexCovered = Math.min(
    Math.max(0, input.confirmedVendorForexCoveredInr ?? 0),
    Math.max(0, input.confirmedVendorDueInr)
  );
  const netVendorDueInr = Math.max(0, input.confirmedVendorDueInr - forexCovered);
  const committedCashInr =
    input.effectiveBankBalanceInr +
    input.confirmedClientDueInr -
    netVendorDueInr -
    input.pendingOutputGstInr;
  const netAfterExpensesInr = committedCashInr - input.totalForeseenExpensesInr;
  const projectedFyEndNetInr = netAfterExpensesInr + input.pipelineEstimatedNetInr;

  return {
    effectiveBankBalanceInr: Math.round(input.effectiveBankBalanceInr * 100) / 100,
    netVendorDueInr: Math.round(netVendorDueInr * 100) / 100,
    committedCashInr: Math.round(committedCashInr * 100) / 100,
    netAfterExpensesInr: Math.round(netAfterExpensesInr * 100) / 100,
    projectedFyEndNetInr: Math.round(projectedFyEndNetInr * 100) / 100,
  };
}
