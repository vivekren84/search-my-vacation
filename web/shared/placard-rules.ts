export const READINESS_CHECKLIST_ITEMS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "stays_confirmed", label: "Stays Confirmed" },
  { key: "transport_assigned", label: "Transport / Cab Assigned" },
  { key: "roster_verified", label: "Traveller Roster Verified" },
  { key: "itinerary_exported", label: "White-Label Itinerary Exported" },
  { key: "payment_settled", label: "Payment Settled (Balance Due = ₹0)" },
  { key: "voucher_published", label: "Active Voucher Published" },
  { key: "placard_sent", label: "Placard Sent" },
];

export const DEFAULT_READINESS_CHECKLIST: Record<string, boolean> = {
  stays_confirmed: false,
  transport_assigned: false,
  roster_verified: false,
  itinerary_exported: false,
  payment_settled: false,
  voucher_published: false,
  placard_sent: false,
};

export function countChecklistReady(checklist: Record<string, unknown> | null | undefined): number {
  if (!checklist || typeof checklist !== "object") return 0;
  return READINESS_CHECKLIST_ITEMS.filter((item) => Boolean(checklist[item.key])).length;
}

export function getIstDateIso(offsetDays = 0): string {
  const istToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  if (offsetDays === 0) return istToday;
  const d = new Date(`${istToday}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

export function isTerminalTripRecord(trip: {
  dealStage?: string | null;
  tripStatus?: string | null;
  notes?: string | null;
  isArchived?: boolean | null;
}): boolean {
  if (trip.isArchived) return true;
  const ds = (trip.dealStage || "").trim().toLowerCase();
  const ts = (trip.tripStatus || "").trim().toLowerCase();
  const notes = (trip.notes || "").trim().toLowerCase();

  if (
    ds === "completed" ||
    ds === "complete" ||
    ds === "cancelled" ||
    ds === "canceled" ||
    ds === "paused" ||
    ds === "lost" ||
    ds === "archived" ||
    ds === "on hold"
  ) {
    return true;
  }

  if (
    ts.includes("complete") ||
    ts.includes("returned") ||
    ts.includes("cancel") ||
    ts.includes("lost") ||
    ts.includes("paused") ||
    ts.includes("archived") ||
    ts === "on hold"
  ) {
    return true;
  }

  if (notes.includes("trip complete")) {
    return true;
  }

  return false;
}

export function isTripEligibleForT2Placard(params: {
  dealStage?: string | null;
  tripStatus?: string | null;
  notes?: string | null;
  isArchived?: boolean | null;
  startDate?: string | null;
  placardStatus?: string | null;
}): boolean {
  if (isTerminalTripRecord(params)) return false;
  const ds = (params.dealStage || "").trim();
  if (ds !== "Booked/Won" && ds !== "In Travel" && ds !== "In Travel / Active") return false;
  if ((params.placardStatus || "pending") !== "pending") return false;
  const startIso = params.startDate ? params.startDate.slice(0, 10) : "";
  if (!startIso) return false;
  const todayIst = getIstDateIso(0);
  const plus2Ist = getIstDateIso(2);
  return startIso >= todayIst && startIso <= plus2Ist;
}
