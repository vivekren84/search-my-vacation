/**
 * Search My Vacation (SMV) — Verified 2027 India Holiday & Travel Calendar Data
 * Phase 1: Pure TypeScript data source & UTC-safe calendar grid helpers.
 *
 * Rules:
 * - Store dates strictly as ISO strings ("YYYY-MM-DD").
 * - Compute weekday labels & month-grid alignments dynamically via UTC Date / Intl.DateTimeFormat.
 * - Zero discount wording, zero rail booking copy, zero prohibited brand terminology.
 */

export type CalendarStateCode = "ALL" | "TN" | "KA" | "KL" | "TS" | "AP" | "MH";

export type HolidayCategory = "central_gazetted" | "central_restricted" | "state_gazetted";

export interface HolidayEntry2027 {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
  category: HolidayCategory;
  states: CalendarStateCode[]; // ["ALL"] for Central, or specific state codes
  gazetteRef?: string;
  isLunarTentative?: boolean;
  notes?: string;
}

export interface MonthlyTravelIdea2027 {
  month: number; // 1..12
  monthName: string;
  shortName: string;
  headline: string;
  destinations: string;
  ideaText: string;
  bannerImage: string;
}

export interface LongWeekendWindow2027 {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  spanLabel: string;
  totalDays: number;
  leaveType: "no_leave" | "leave_multiplier";
  leaveSummary: string;
  occasion: string;
  applicability: string;
  states: CalendarStateCode[];
}

export interface MonthGridCell2027 {
  date: string | null; // YYYY-MM-DD or null for leading/trailing blank
  dayOfMonth: number | null;
  weekdayIndex: number; // 0 (Sun) .. 6 (Sat)
  isWeekend: boolean;
}

export const STATE_METADATA: ReadonlyArray<{
  code: CalendarStateCode;
  label: string;
  gazetteRef: string;
}> = [
  { code: "ALL", label: "All India", gazetteRef: "DoPT OM F. No. 12/2/2023-JCA (16 Jul 2026)" },
  { code: "TN", label: "Tamil Nadu", gazetteRef: "G.O. (Ms.) No. 613 (6 Oct 2026)" },
  { code: "KA", label: "Karnataka", gazetteRef: "DPAR 12 HHL 2026 (21 Nov 2026)" },
  { code: "KL", label: "Kerala", gazetteRef: "G.O. (P) No. 22/2026/GAD (1 Oct 2026)" },
  { code: "TS", label: "Telangana", gazetteRef: "GAD (Spl.E) Dept (28 Nov 2026)" },
  { code: "AP", label: "Andhra Pradesh", gazetteRef: "G.O. Rt. No. 2231 (30 Nov 2026)" },
  { code: "MH", label: "Maharashtra", gazetteRef: "GAD Verified Highlights (2026)" },
];

/**
 * 1. Central Government — DoPT Gazetted (17 entries across 16 dates)
 */
export const CENTRAL_GAZETTED_2027: readonly HolidayEntry2027[] = [
  { id: "cg-01", date: "2027-01-26", name: "Republic Day", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-02", date: "2027-03-10", name: "Id-ul-Fitr (Ramzan)", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA", isLunarTentative: true },
  { id: "cg-03", date: "2027-03-23", name: "Holi", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-04", date: "2027-03-26", name: "Good Friday", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-05", date: "2027-04-15", name: "Ram Navami", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-06", date: "2027-04-19", name: "Mahavir Jayanti", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-07", date: "2027-05-17", name: "Id-ul-Zuha (Bakrid)", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA", isLunarTentative: true },
  { id: "cg-08", date: "2027-05-20", name: "Buddha Purnima", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-09", date: "2027-06-16", name: "Muharram", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA", isLunarTentative: true },
  { id: "cg-10", date: "2027-08-15", name: "Independence Day", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-11", date: "2027-08-15", name: "Milad-un-Nabi / Id-e-Milad", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA", isLunarTentative: true, notes: "Same day as Independence Day" },
  { id: "cg-12", date: "2027-08-25", name: "Janmashtami (Vaishnav)", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-13", date: "2027-10-02", name: "Mahatma Gandhi's Birthday", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-14", date: "2027-10-09", name: "Dussehra (Vijayadashami)", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-15", date: "2027-10-29", name: "Diwali (Deepavali)", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-16", date: "2027-11-14", name: "Guru Nanak's Birthday", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
  { id: "cg-17", date: "2027-12-25", name: "Christmas Day", category: "central_gazetted", states: ["ALL"], gazetteRef: "DoPT OM F. No. 12/2/2023-JCA" },
];

/**
 * 2. Key Central Restricted Holidays (26 entries)
 */
export const CENTRAL_RESTRICTED_2027: readonly HolidayEntry2027[] = [
  { id: "cr-01", date: "2027-01-01", name: "New Year's Day", category: "central_restricted", states: ["ALL"] },
  { id: "cr-02", date: "2027-01-14", name: "Makar Sankranti / Uttarayan / Magha Bihu / Bhogi", category: "central_restricted", states: ["ALL"] },
  { id: "cr-03", date: "2027-01-15", name: "Pongal / Vasi Uttarayan / Guru Gobind Singh's Birthday", category: "central_restricted", states: ["ALL"] },
  { id: "cr-04", date: "2027-02-11", name: "Basant Panchami / Sri Panchami", category: "central_restricted", states: ["ALL"] },
  { id: "cr-05", date: "2027-02-19", name: "Shivaji Jayanti", category: "central_restricted", states: ["ALL"] },
  { id: "cr-06", date: "2027-03-05", name: "Jamat-ul-Vida", category: "central_restricted", states: ["ALL"], isLunarTentative: true },
  { id: "cr-07", date: "2027-03-06", name: "Maha Shivaratri", category: "central_restricted", states: ["ALL"] },
  { id: "cr-08", date: "2027-03-22", name: "Holika Dahan / Dolyatra", category: "central_restricted", states: ["ALL"] },
  { id: "cr-09", date: "2027-03-28", name: "Easter Sunday", category: "central_restricted", states: ["ALL"] },
  { id: "cr-10", date: "2027-04-07", name: "Chaitra Sukladi / Gudi Padwa / Ugadi / Cheti Chand / First Navratra", category: "central_restricted", states: ["ALL"] },
  { id: "cr-11", date: "2027-04-14", name: "Vaisakhi / Vishu / Tamil New Year (Meshadi)", category: "central_restricted", states: ["ALL"] },
  { id: "cr-12", date: "2027-04-15", name: "Poila Boishakh (Nababarsha) / Bohag Bihu", category: "central_restricted", states: ["ALL"] },
  { id: "cr-13", date: "2027-07-05", name: "Rath Yatra", category: "central_restricted", states: ["ALL"] },
  { id: "cr-14", date: "2027-08-15", name: "Parsi New Year / Navroz", category: "central_restricted", states: ["ALL"] },
  { id: "cr-15", date: "2027-08-17", name: "Raksha Bandhan", category: "central_restricted", states: ["ALL"] },
  { id: "cr-16", date: "2027-09-04", name: "Ganesh Chaturthi / Vinayak Chaturthi", category: "central_restricted", states: ["ALL"] },
  { id: "cr-17", date: "2027-09-12", name: "Onam / Thiru Onam", category: "central_restricted", states: ["ALL"] },
  { id: "cr-27", date: "2027-10-06", name: "Durga Puja (Maha Saptami)", category: "central_restricted", states: ["ALL"] },
  { id: "cr-28", date: "2027-10-07", name: "Durga Puja (Maha Ashtami)", category: "central_restricted", states: ["ALL"] },
  { id: "cr-18", date: "2027-10-08", name: "Durga Puja (Maha Navami) / Ayutha Pooja", category: "central_restricted", states: ["ALL"] },
  { id: "cr-19", date: "2027-10-15", name: "Maharishi Valmiki's Birthday", category: "central_restricted", states: ["ALL"] },
  { id: "cr-20", date: "2027-10-18", name: "Karwa Chauth", category: "central_restricted", states: ["ALL"] },
  { id: "cr-21", date: "2027-10-28", name: "Naraka Chaturdasi", category: "central_restricted", states: ["ALL"] },
  { id: "cr-22", date: "2027-10-30", name: "Govardhan Puja / Gujarati New Year (Bestu Varas)", category: "central_restricted", states: ["ALL"] },
  { id: "cr-23", date: "2027-10-31", name: "Bhai Duj", category: "central_restricted", states: ["ALL"] },
  { id: "cr-24", date: "2027-11-04", name: "Chhath Puja (Evening Arghya)", category: "central_restricted", states: ["ALL"] },
  { id: "cr-29", date: "2027-11-05", name: "Chhath Puja (Morning Arghya)", category: "central_restricted", states: ["ALL"] },
  { id: "cr-25", date: "2027-11-24", name: "Guru Tegh Bahadur's Martyrdom Day", category: "central_restricted", states: ["ALL"] },
  { id: "cr-26", date: "2027-12-24", name: "Christmas Eve", category: "central_restricted", states: ["ALL"] },
];

export interface PanIndiaFestivalGroup2027 {
  region: string;
  items: ReadonlyArray<{ name: string; dateLabel: string }>;
}

export const PAN_INDIA_FESTIVAL_HIGHLIGHTS_2027: readonly PanIndiaFestivalGroup2027[] = [
  {
    region: "North & Central",
    items: [
      { name: "Makar Sankranti", dateLabel: "Jan 14" },
      { name: "Maha Shivaratri", dateLabel: "Mar 6" },
      { name: "Vaisakhi", dateLabel: "Apr 14" },
      { name: "Raksha Bandhan", dateLabel: "Aug 17" },
      { name: "Karwa Chauth", dateLabel: "Oct 18" },
      { name: "Govardhan Puja", dateLabel: "Oct 30" },
    ],
  },
  {
    region: "South",
    items: [
      { name: "Pongal / Sankranti", dateLabel: "Jan 15" },
      { name: "Ugadi", dateLabel: "Apr 7" },
      { name: "Vishu / Tamil New Year", dateLabel: "Apr 14" },
      { name: "Onam", dateLabel: "Sep 12" },
      { name: "Ayutha Pooja", dateLabel: "Oct 8" },
    ],
  },
  {
    region: "West",
    items: [
      { name: "Uttarayan", dateLabel: "Jan 14–15" },
      { name: "Gudi Padwa", dateLabel: "Apr 7" },
      { name: "Parsi New Year (Navroz)", dateLabel: "Aug 15" },
      { name: "Ganesh Chaturthi", dateLabel: "Sep 4" },
      { name: "Bestu Varas (Gujarati New Year)", dateLabel: "Oct 30" },
    ],
  },
  {
    region: "East & Northeast",
    items: [
      { name: "Magha Bihu", dateLabel: "Jan 14" },
      { name: "Poila Boishakh / Bohag Bihu", dateLabel: "Apr 15" },
      { name: "Rath Yatra", dateLabel: "Jul 5" },
      { name: "Durga Puja", dateLabel: "Oct 6–9" },
      { name: "Chhath Puja", dateLabel: "Nov 4–5" },
    ],
  },
];

/**
 * 3. Official State Gazette Datasets (Verified V1 Set: TN, KA, KL, TS, AP, MH)
 */
export const STATE_GAZETTED_2027: readonly HolidayEntry2027[] = [
  // Tamil Nadu — G.O. (Ms.) No. 613 (6 Oct 2026) (Excludes 04-01 Bank Annual Closing)
  { id: "tn-01", date: "2027-01-01", name: "New Year's Day", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-02", date: "2027-01-15", name: "Pongal", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-03", date: "2027-01-16", name: "Thiruvalluvar Day", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-04", date: "2027-01-17", name: "Uzhavar Thirunal", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-05", date: "2027-01-22", name: "Thai Poosam", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-06", date: "2027-01-26", name: "Republic Day", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-07", date: "2027-03-10", name: "Ramzan (Id-ul-Fitr)", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613", isLunarTentative: true },
  { id: "tn-08", date: "2027-03-26", name: "Good Friday", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-09", date: "2027-04-07", name: "Telugu New Year's Day", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-10", date: "2027-04-14", name: "Tamil New Year's Day & Dr. B.R. Ambedkar's Birthday", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-11", date: "2027-05-01", name: "May Day", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-12", date: "2027-05-17", name: "Bakrid", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613", isLunarTentative: true },
  { id: "tn-13", date: "2027-06-15", name: "Muharram", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613", isLunarTentative: true, notes: "1 day earlier than DoPT" },
  { id: "tn-14", date: "2027-08-15", name: "Independence Day & Milad-un-Nabi", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613", isLunarTentative: true },
  { id: "tn-15", date: "2027-08-25", name: "Krishna Jayanthi", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-16", date: "2027-09-04", name: "Vinayakar Chathurthi", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-17", date: "2027-10-02", name: "Gandhi Jayanthi", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-18", date: "2027-10-08", name: "Ayutha Pooja", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-19", date: "2027-10-09", name: "Vijaya Dasami", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },
  { id: "tn-20", date: "2027-10-28", name: "Deepavali", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613", notes: "1 day earlier than DoPT" },
  { id: "tn-21", date: "2027-12-25", name: "Christmas", category: "state_gazetted", states: ["TN"], gazetteRef: "G.O. (Ms.) No. 613" },

  // Karnataka — DPAR 12 HHL 2026 (21 Nov 2026)
  { id: "ka-01", date: "2027-01-15", name: "Makara Sankranti", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-02", date: "2027-01-26", name: "Republic Day", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-03", date: "2027-03-06", name: "Maha Shivaratri", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-04", date: "2027-03-10", name: "Ramzan", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026", isLunarTentative: true },
  { id: "ka-05", date: "2027-03-26", name: "Good Friday", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-06", date: "2027-04-07", name: "Ugadi", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-07", date: "2027-04-14", name: "Dr. B.R. Ambedkar Jayanti", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-08", date: "2027-05-01", name: "Labour Day", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-09", date: "2027-05-17", name: "Bakrid", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026", isLunarTentative: true },
  { id: "ka-10", date: "2027-06-16", name: "Last Day of Moharam", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026", isLunarTentative: true },
  { id: "ka-11", date: "2027-09-04", name: "Varasiddhi Vinayaka Vrata", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-12", date: "2027-09-29", name: "Mahalaya Amavasya", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-13", date: "2027-10-02", name: "Gandhi Jayanti", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-14", date: "2027-10-15", name: "Valmiki Jayanti", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-15", date: "2027-10-28", name: "Naraka Chaturdashi", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-16", date: "2027-10-30", name: "Deepavali", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-17", date: "2027-11-01", name: "Kannada Rajyotsava", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },
  { id: "ka-18", date: "2027-11-16", name: "Kanakadasa Jayanti", category: "state_gazetted", states: ["KA"], gazetteRef: "DPAR 12 HHL 2026" },

  // Kerala — G.O. (P) No. 22/2026/GAD (1 Oct 2026)
  { id: "kl-01", date: "2027-01-02", name: "Mannam Jayanthi", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-02", date: "2027-01-26", name: "Republic Day", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-03", date: "2027-03-06", name: "Maha Sivarathri", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-04", date: "2027-03-10", name: "Id-ul-Fitr", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD", isLunarTentative: true },
  { id: "kl-05", date: "2027-03-25", name: "Maundy Thursday", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-06", date: "2027-03-26", name: "Good Friday", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-07", date: "2027-04-14", name: "Dr. B.R. Ambedkar Jayanthi", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-08", date: "2027-04-15", name: "Vishu", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-09", date: "2027-05-01", name: "May Day", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-10", date: "2027-05-17", name: "Bakrid", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD", isLunarTentative: true },
  { id: "kl-11", date: "2027-06-15", name: "Muharram", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD", isLunarTentative: true },
  { id: "kl-12", date: "2027-08-02", name: "Karkadaka Vavu", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-13", date: "2027-08-24", name: "Sreekrishna Jayanthi", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-14", date: "2027-08-28", name: "Ayyan Kali Jayanthi", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-15", date: "2027-09-13", name: "Third Onam", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD", notes: "First Onam 11 Sep (Sat) & Thiruvonam 12 Sep (Sun)" },
  { id: "kl-16", date: "2027-09-14", name: "Fourth Onam", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-17", date: "2027-09-15", name: "Sree Narayana Guru Jayanthi", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-18", date: "2027-09-22", name: "Sree Narayana Guru Samadhi", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-19", date: "2027-10-02", name: "Gandhi Jayanti", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-20", date: "2027-10-28", name: "Deepavali", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },
  { id: "kl-21", date: "2027-12-25", name: "Christmas", category: "state_gazetted", states: ["KL"], gazetteRef: "G.O. (P) No. 22/2026/GAD" },

  // Telangana — GAD (Spl.E) Dept (28 Nov 2026)
  { id: "ts-01", date: "2027-01-14", name: "Bhogi", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-02", date: "2027-01-15", name: "Sankranti", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-03", date: "2027-01-26", name: "Republic Day", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-04", date: "2027-03-06", name: "Maha Shivaratri", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-05", date: "2027-03-10", name: "Eid-ul-Fitr", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept", isLunarTentative: true },
  { id: "ts-06", date: "2027-03-11", name: "Following Day of Ramzan", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept", isLunarTentative: true },
  { id: "ts-07", date: "2027-03-23", name: "Holi", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-08", date: "2027-03-26", name: "Good Friday", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-09", date: "2027-04-05", name: "Babu Jagjivan Ram Birthday", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-10", date: "2027-04-07", name: "Ugadi", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-11", date: "2027-04-14", name: "Ambedkar Jayanti", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-12", date: "2027-04-15", name: "Sri Rama Navami", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-13", date: "2027-05-17", name: "Bakrid", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept", isLunarTentative: true },
  { id: "ts-14", date: "2027-06-16", name: "10th Muharram", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept", isLunarTentative: true },
  { id: "ts-15", date: "2027-08-02", name: "Bonalu", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-16", date: "2027-08-15", name: "Independence Day & Eid Milad-un-Nabi", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept", isLunarTentative: true },
  { id: "ts-17", date: "2027-08-26", name: "Sri Krishna Astami", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-18", date: "2027-09-04", name: "Vinayaka Chavithi", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-19", date: "2027-10-02", name: "Gandhi Jayanti", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-20", date: "2027-10-07", name: "Saddula Bathukamma", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-21", date: "2027-10-09", name: "Vijaya Dasami", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-22", date: "2027-10-10", name: "Following Day of Vijaya Dasami", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-23", date: "2027-10-29", name: "Deepavali", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-24", date: "2027-11-14", name: "Guru Nanak Jayanthi", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-25", date: "2027-12-25", name: "Christmas", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },
  { id: "ts-26", date: "2027-12-26", name: "Boxing Day", category: "state_gazetted", states: ["TS"], gazetteRef: "GAD (Spl.E) Dept" },

  // Andhra Pradesh — G.O. Rt. No. 2231 (30 Nov 2026)
  { id: "ap-01", date: "2027-01-14", name: "Bhogi", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-02", date: "2027-01-15", name: "Sankranti", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-03", date: "2027-01-26", name: "Republic Day", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-04", date: "2027-03-06", name: "Maha Shivaratri", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-05", date: "2027-03-10", name: "Ramzan", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231", isLunarTentative: true },
  { id: "ap-06", date: "2027-03-22", name: "Holi", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-07", date: "2027-03-26", name: "Good Friday", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-08", date: "2027-04-05", name: "Babu Jagjivan Ram Birthday", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-09", date: "2027-04-07", name: "Ugadi", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-10", date: "2027-04-14", name: "Ambedkar Jayanti", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-11", date: "2027-04-15", name: "Sri Rama Navami", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-12", date: "2027-05-17", name: "Bakrid", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231", isLunarTentative: true },
  { id: "ap-13", date: "2027-06-16", name: "10th Muharram", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231", isLunarTentative: true },
  { id: "ap-14", date: "2027-08-13", name: "Varalakshmi Vratham", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-15", date: "2027-08-15", name: "Independence Day & Milad-un-Nabi", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231", isLunarTentative: true },
  { id: "ap-16", date: "2027-08-24", name: "Sri Krishna Astami", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-17", date: "2027-09-04", name: "Vinayaka Chavithi", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-18", date: "2027-10-02", name: "Gandhi Jayanti", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-19", date: "2027-10-09", name: "Vijaya Dasami", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-20", date: "2027-10-29", name: "Deepavali", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },
  { id: "ap-21", date: "2027-12-25", name: "Christmas", category: "state_gazetted", states: ["AP"], gazetteRef: "G.O. Rt. No. 2231" },

  // Maharashtra — GAD Verified Highlights
  { id: "mh-01", date: "2027-01-26", name: "Republic Day", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-02", date: "2027-02-19", name: "Chhatrapati Shivaji Maharaj Jayanti", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-03", date: "2027-03-10", name: "Ramzan Id", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD", isLunarTentative: true },
  { id: "mh-04", date: "2027-03-23", name: "Holi", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-05", date: "2027-03-26", name: "Good Friday", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-06", date: "2027-04-07", name: "Gudi Padwa", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-07", date: "2027-04-14", name: "Dr. Babasaheb Ambedkar Jayanti", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-08", date: "2027-04-19", name: "Mahavir Jayanti", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-09", date: "2027-05-01", name: "Maharashtra Day", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-10", date: "2027-05-17", name: "Bakrid", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD", isLunarTentative: true },
  { id: "mh-11", date: "2027-05-20", name: "Buddha Purnima", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-12", date: "2027-06-16", name: "Muharram", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD", isLunarTentative: true },
  { id: "mh-13", date: "2027-08-15", name: "Independence Day & Parsi New Year", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-14", date: "2027-08-25", name: "Janmashtami", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-15", date: "2027-09-04", name: "Ganesh Chaturthi", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-16", date: "2027-10-02", name: "Gandhi Jayanti", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-17", date: "2027-10-09", name: "Dasara", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-18", date: "2027-10-29", name: "Diwali (Laxmi Pujan)", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-19", date: "2027-11-14", name: "Guru Nanak Birthday", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
  { id: "mh-20", date: "2027-12-25", name: "Christmas", category: "state_gazetted", states: ["MH"], gazetteRef: "Maharashtra GAD" },
];

/**
 * 4. Monthly Travel Ideas (zero discount words, zero rail mentions)
 */
export const MONTHLY_TRAVEL_IDEAS_2027: readonly MonthlyTravelIdea2027[] = [
  { month: 1, monthName: "January", shortName: "Jan", headline: "Himalayan snow escapes", destinations: "Himachal, Uttarakhand or Sikkim", ideaText: "Himalayan snow escapes — Himachal, Uttarakhand or Sikkim.", bannerImage: "/images/journey-moods/escape.webp" },
  { month: 2, monthName: "February", shortName: "Feb", headline: "Backwaters, beaches and heritage", destinations: "Kerala or Goa", ideaText: "Backwaters, beaches and heritage — Kerala or Goa.", bannerImage: "/images/journey-moods/relax.webp" },
  { month: 3, monthName: "March", shortName: "Mar", headline: "Spring festivals", destinations: "Mathura, Vrindavan or Shantiniketan", ideaText: "Spring festivals — Mathura, Vrindavan or Shantiniketan.", bannerImage: "/images/journey-moods/celebrate.webp" },
  { month: 4, monthName: "April", shortName: "Apr", headline: "Tea gardens and hills", destinations: "Darjeeling, Ooty or Munnar", ideaText: "Tea gardens and hills — Darjeeling, Ooty or Munnar.", bannerImage: "/images/journey-moods/explore.webp" },
  { month: 5, monthName: "May", shortName: "May", headline: "Coastal breaks", destinations: "Goa, Andamans or Lakshadweep", ideaText: "Coastal breaks — Goa, Andamans or Lakshadweep.", bannerImage: "/images/hero-coastal-family.webp" },
  { month: 6, monthName: "June", shortName: "Jun", headline: "Mist and hill stations", destinations: "Ooty, Kodaikanal or Coorg", ideaText: "Mist and hill stations — Ooty, Kodaikanal or Coorg.", bannerImage: "/images/journey-moods/romance.webp" },
  { month: 7, monthName: "July", shortName: "Jul", headline: "Monsoon escapes", destinations: "Lonavala, Cherrapunji or Western Ghats", ideaText: "Monsoon escapes — Lonavala, Cherrapunji or Western Ghats.", bannerImage: "/images/journey-moods/memory-maker.webp" },
  { month: 8, monthName: "August", shortName: "Aug", headline: "Extended international breaks", destinations: "Sri Lanka or Southeast Asia", ideaText: "Extended international breaks — Sri Lanka or Southeast Asia.", bannerImage: "/images/golden-hour.png" },
  { month: 9, monthName: "September", shortName: "Sep", headline: "Crisp sightseeing", destinations: "Ladakh, Sikkim or Bhutan", ideaText: "Crisp sightseeing — Ladakh, Sikkim or Bhutan.", bannerImage: "/images/journey-moods/explore.webp" },
  { month: 10, monthName: "October", shortName: "Oct", headline: "Festive family journeys", destinations: "Rajasthan, Gujarat or Dubai", ideaText: "Festive family journeys — Rajasthan, Gujarat or Dubai.", bannerImage: "/images/journey-moods/celebrate.webp" },
  { month: 11, monthName: "November", shortName: "Nov", headline: "Cultural & spiritual trails", destinations: "Varanasi, Ayodhya or Rameswaram", ideaText: "Cultural & spiritual trails — Varanasi, Ayodhya or Rameswaram.", bannerImage: "/images/homepage/our-promise-planning.webp" },
  { month: 12, monthName: "December", shortName: "Dec", headline: "Year-end escapes", destinations: "Europe, Thailand or winter wonderlands", ideaText: "Year-end escapes — Europe, Thailand or winter wonderlands.", bannerImage: "/images/journey-moods/romance.webp" },
];

/**
 * 5. Curated Long Weekend Windows (10 windows)
 */
export const LONG_WEEKENDS_2027: readonly LongWeekendWindow2027[] = [
  {
    id: "lw-01",
    startDate: "2027-01-15",
    endDate: "2027-01-17",
    spanLabel: "Jan 15–17",
    totalDays: 3,
    leaveType: "no_leave",
    leaveSummary: "No-Leave (3 days; + optional Thu 14 Jan Bhogi = 4 days)",
    occasion: "Pongal / Sankranti",
    applicability: "Regional Observance",
    states: ["TN", "KA", "TS", "AP"],
  },
  {
    id: "lw-02",
    startDate: "2027-01-23",
    endDate: "2027-01-26",
    spanLabel: "Jan 23–26",
    totalDays: 4,
    leaveType: "leave_multiplier",
    leaveSummary: "1 leave: Mon 25 Jan",
    occasion: "Republic Day",
    applicability: "All India",
    states: ["ALL"],
  },
  {
    id: "lw-03",
    startDate: "2027-03-20",
    endDate: "2027-03-28",
    spanLabel: "Mar 20–28",
    totalDays: 9,
    leaveType: "leave_multiplier",
    leaveSummary: "Leave Mon 22, Wed 24 & Thu 25 Mar (Mar 26–28 = 3 days No-Leave All India)",
    occasion: "Holi & Good Friday",
    applicability: "All India",
    states: ["ALL"],
  },
  {
    id: "lw-04",
    startDate: "2027-04-14",
    endDate: "2027-04-19",
    spanLabel: "Apr 14–19",
    totalDays: 6,
    leaveType: "leave_multiplier",
    leaveSummary: "1 leave: Fri 16 Apr (where Apr 14–15 are off)",
    occasion: "Vaisakhi / Vishu / Tamil New Year, Ram Navami & Mahavir Jayanti",
    applicability: "Pan-India / Regional",
    states: ["ALL", "TN", "KL", "TS", "AP", "MH"],
  },
  {
    id: "lw-05",
    startDate: "2027-05-15",
    endDate: "2027-05-17",
    spanLabel: "May 15–17",
    totalDays: 3,
    leaveType: "no_leave",
    leaveSummary: "No-Leave (3 days)",
    occasion: "Bakrid*",
    applicability: "All India",
    states: ["ALL"],
  },
  {
    id: "lw-06",
    startDate: "2027-08-13",
    endDate: "2027-08-15",
    spanLabel: "Aug 13–15",
    totalDays: 3,
    leaveType: "no_leave",
    leaveSummary: "No-Leave (3 days)",
    occasion: "Varalakshmi Vratham",
    applicability: "Regional Observance",
    states: ["AP"],
  },
  {
    id: "lw-07",
    startDate: "2027-09-11",
    endDate: "2027-09-14",
    spanLabel: "Sep 11–14",
    totalDays: 4,
    leaveType: "no_leave",
    leaveSummary: "No-Leave (4 days)",
    occasion: "Onam",
    applicability: "Regional Observance",
    states: ["KL"],
  },
  {
    id: "lw-08",
    startDate: "2027-10-08",
    endDate: "2027-10-10",
    spanLabel: "Oct 8–10",
    totalDays: 3,
    leaveType: "no_leave",
    leaveSummary: "No-Leave (3 days)",
    occasion: "Durga Puja (Maha Navami) / Ayutha Pooja & Dussehra",
    applicability: "Pan-India / Regional",
    states: ["ALL", "TN"],
  },
  {
    id: "lw-09",
    startDate: "2027-10-28",
    endDate: "2027-10-31",
    spanLabel: "Oct 28–31",
    totalDays: 4,
    leaveType: "no_leave",
    leaveSummary: "No-Leave if both Oct 28 & 29 off, else 1 leave",
    occasion: "Naraka Chaturdasi, Deepavali & Gujarati New Year",
    applicability: "Pan-India / Regional",
    states: ["ALL", "TN", "KA", "KL"],
  },
  {
    id: "lw-10",
    startDate: "2027-12-24",
    endDate: "2027-12-26",
    spanLabel: "Dec 24–26",
    totalDays: 3,
    leaveType: "leave_multiplier",
    leaveSummary: "1 leave: Fri 24 Dec",
    occasion: "Christmas Eve & Christmas",
    applicability: "All India",
    states: ["ALL"],
  },
];

// ============================================================================
// Dynamic UTC Calendar Math & Query Helpers (Zero Hardcoded Weekdays)
// ============================================================================

const WEEKDAY_SHORT_FMT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  timeZone: "UTC",
});

const MONTH_DAY_FMT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function parseIsoDateUtc(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function getWeekdayUtc(isoDate: string): number {
  return parseIsoDateUtc(isoDate).getUTCDay();
}

export function formatWeekdayShortUtc(isoDate: string): string {
  return WEEKDAY_SHORT_FMT.format(parseIsoDateUtc(isoDate));
}

export function formatMonthDayUtc(isoDate: string): string {
  return MONTH_DAY_FMT.format(parseIsoDateUtc(isoDate));
}

export function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/**
 * Generates Sunday-to-Saturday grid cells for any 2027 month (1..12).
 */
export function buildMonthGrid2027(month: number): MonthGridCell2027[] {
  const firstDayWeekday = new Date(Date.UTC(2027, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(2027, month, 0)).getUTCDate();
  const totalSlots = Math.ceil((firstDayWeekday + daysInMonth) / 7) * 7;

  const cells: MonthGridCell2027[] = [];
  for (let i = 0; i < totalSlots; i++) {
    const dayNum = i - firstDayWeekday + 1;
    const weekdayIndex = i % 7;
    if (dayNum < 1 || dayNum > daysInMonth) {
      cells.push({
        date: null,
        dayOfMonth: null,
        weekdayIndex,
        isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
      });
    } else {
      const date = `2027-${pad2(month)}-${pad2(dayNum)}`;
      cells.push({
        date,
        dayOfMonth: dayNum,
        weekdayIndex,
        isWeekend: weekdayIndex === 0 || weekdayIndex === 6,
      });
    }
  }
  return cells;
}

export function getHolidaysForState2027(
  stateCode: CalendarStateCode,
  options: { includeRestricted?: boolean } = {}
): HolidayEntry2027[] {
  const { includeRestricted = true } = options;
  const result: HolidayEntry2027[] = [...CENTRAL_GAZETTED_2027];
  if (includeRestricted) {
    result.push(...CENTRAL_RESTRICTED_2027);
  }
  if (stateCode !== "ALL") {
    result.push(...STATE_GAZETTED_2027.filter((h) => h.states.includes(stateCode)));
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}
