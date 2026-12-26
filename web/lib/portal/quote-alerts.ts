import { getIstDateIso, isTerminalTripRecord } from "@/lib/portal/placard-reminders";

const MONTH_INDEX: Record<string, number> = {
  january: 1, jan: 1, "1": 1, "01": 1,
  february: 2, feb: 2, "2": 2, "02": 2,
  march: 3, mar: 3, "3": 3, "03": 3,
  april: 4, apr: 4, "4": 4, "04": 4,
  may: 5, "5": 5, "05": 5,
  june: 6, jun: 6, "6": 6, "06": 6,
  july: 7, jul: 7, "7": 7, "07": 7,
  august: 8, aug: 8, "8": 8, "08": 8,
  september: 9, sep: 9, sept: 9, "9": 9, "09": 9,
  october: 10, oct: 10, "10": 10,
  november: 11, nov: 11, "11": 11,
  december: 12, dec: 12, "12": 12,
};

export function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.slice(0, 10).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

/**
 * Returns true if the trip is in Column 2 (Curation & Quotes) and not archived/terminal.
 */
export function isCurationQuoteTrip(trip: {
  deal_stage?: string | null;
  trip_status?: string | null;
  is_archived?: boolean | null;
}): boolean {
  if (
    isTerminalTripRecord({
      dealStage: trip.deal_stage,
      tripStatus: trip.trip_status,
      isArchived: Boolean(trip.is_archived),
    })
  ) {
    return false;
  }
  const ds = (trip.deal_stage || "").trim().toLowerCase();
  const ts = (trip.trip_status || "").trim().toLowerCase();
  if (
    ds.includes("book") ||
    ds.includes("won") ||
    ds.includes("in travel") ||
    ds === "complete" ||
    ds === "completed" ||
    ds === "enquiry"
  ) {
    return false;
  }
  return (
    ds === "in progress" ||
    ds.includes("progress") ||
    ds.includes("proposal") ||
    ds.includes("quote") ||
    ds.includes("plan") ||
    ds.includes("discussion") ||
    ts.includes("quote")
  );
}

/**
 * Resolves the target travel date (exact start_date, or 1st day of tentative travel_month/travel_year).
 */
export function resolveQuoteTargetDateIso(trip: {
  start_date?: string | null;
  travel_month?: string | null;
  travel_year?: number | null;
}, todayIst?: string): { targetDateIso: string | null; isTentativeMonth: boolean } {
  if (trip.start_date && /^\d{4}-\d{2}-\d{2}/.test(trip.start_date)) {
    return { targetDateIso: trip.start_date.slice(0, 10), isTentativeMonth: false };
  }
  const rawMonth = (trip.travel_month || "").trim().toLowerCase();
  const monthNum = MONTH_INDEX[rawMonth];
  if (!monthNum) return { targetDateIso: null, isTentativeMonth: false };

  const curIst = todayIst || getIstDateIso();
  const curYear = Number(curIst.slice(0, 4));
  const curMonth = Number(curIst.slice(5, 7));
  const year =
    trip.travel_year && Number(trip.travel_year) >= 2024
      ? Number(trip.travel_year)
      : monthNum < curMonth
        ? curYear + 1
        : curYear;
  return {
    targetDateIso: `${year}-${String(monthNum).padStart(2, "0")}-01`,
    isTentativeMonth: true,
  };
}

/**
 * True when a Column 2 (Curation & Quotes) trip has a start date (or tentative month start)
 * within the next 45 days (IST) and has not been marked Done yet.
 */
export function isQuote45DayAlertDue(
  trip: {
    deal_stage?: string | null;
    trip_status?: string | null;
    is_archived?: boolean | null;
    start_date?: string | null;
    travel_month?: string | null;
    travel_year?: number | null;
    quote_45d_alert_done_at?: string | null;
  },
  todayIst?: string
): { due: boolean; targetDateIso: string | null; isTentativeMonth: boolean } {
  if (trip.quote_45d_alert_done_at) {
    return { due: false, targetDateIso: null, isTentativeMonth: false };
  }
  if (!isCurationQuoteTrip(trip)) {
    return { due: false, targetDateIso: null, isTentativeMonth: false };
  }
  const today = todayIst || getIstDateIso();
  const { targetDateIso, isTentativeMonth } = resolveQuoteTargetDateIso(trip, today);
  if (!targetDateIso) {
    return { due: false, targetDateIso: null, isTentativeMonth: false };
  }
  const cutoffIso = addDaysIso(today, 45);
  return {
    due: targetDateIso <= cutoffIso,
    targetDateIso,
    isTentativeMonth,
  };
}

export function isSnoozedForAdvisor(
  snoozeMap: unknown,
  advisorEmail: string,
  nowMs = Date.now()
): boolean {
  if (!snoozeMap || typeof snoozeMap !== "object") return false;
  const raw = (snoozeMap as Record<string, unknown>)[advisorEmail.toLowerCase()];
  if (typeof raw !== "string" || !raw) return false;
  const untilMs = Date.parse(raw);
  return Number.isFinite(untilMs) && untilMs > nowMs;
}
