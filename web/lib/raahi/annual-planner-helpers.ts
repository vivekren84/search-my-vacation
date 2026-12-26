import { RAAHI_DESTINATION_MATRIX } from "./matrix";
import type { AnnualQuarter } from "./milestone4-types";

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
