export function formatDurationFromNights(nights: number): string {
  if (!Number.isFinite(nights) || nights < 1) return "";
  const n = Math.floor(nights);
  return `${n}N/${n + 1}D`;
}

export function parseNightsFromDuration(label: string): number | null {
  const trimmed = label.trim();
  if (!trimmed) return null;

  const fullMatch = trimmed.match(/(\d+)\s*N(?:\s*\/\s*(\d+)\s*D)?/i);
  if (fullMatch) {
    if (fullMatch[2]) {
      const days = parseInt(fullMatch[2], 10);
      if (Number.isFinite(days) && days >= 2) return days - 1;
    }
    const nights = parseInt(fullMatch[1], 10);
    if (Number.isFinite(nights) && nights >= 1) return nights;
  }

  const daysOnly = trimmed.match(/(\d+)\s*D\b/i);
  if (daysOnly) {
    const days = parseInt(daysOnly[1], 10);
    if (Number.isFinite(days) && days >= 2) return days - 1;
  }

  return null;
}

export function computeNextPaxForTravelType(params: {
  nextType: string;
  prevType: string;
  currentAdults: number;
  currentChildren: number;
}): { adults: number; children: number; locked: boolean } {
  const { nextType, prevType, currentAdults, currentChildren } = params;
  if (nextType === "Solo") {
    return { adults: 1, children: 0, locked: true };
  }

  const safeAdults = Number.isFinite(currentAdults) ? currentAdults : 0;
  const safeChildren = Number.isFinite(currentChildren) ? currentChildren : 0;
  const total = safeAdults + safeChildren;

  if (prevType === "Solo" || total <= 1) {
    return { adults: 2, children: 0, locked: false };
  }

  return {
    adults: Math.max(1, safeAdults),
    children: Math.max(0, safeChildren),
    locked: false,
  };
}

export function getTodayIsoIST(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value || "2026";
  const m = parts.find((p) => p.type === "month")?.value || "01";
  const d = parts.find((p) => p.type === "day")?.value || "01";
  return `${y}-${m}-${d}`;
}

export function addDaysToIso(isoDate: string, days: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export function diffDaysIso(startIso: string, endIso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startIso) || !/^\d{4}-\d{2}-\d{2}$/.test(endIso)) {
    return 0;
  }
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  const sUtc = Date.UTC(sy, sm - 1, sd);
  const eUtc = Date.UTC(ey, em - 1, ed);
  return Math.round((eUtc - sUtc) / 86400000);
}
