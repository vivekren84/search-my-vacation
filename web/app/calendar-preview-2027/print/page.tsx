import type { Metadata } from "next";
import HolidayCalendarPrintClient from "@/components/calendar/HolidayCalendarPrintClient";

export const metadata: Metadata = {
  title: "2027 India Holiday & Travel Calendar — Printable Poster | Search My Vacation",
  description:
    "Print-ready 2027 Pan-India Holiday & Travel Calendar poster with verified Central DoPT & State Gazette highlights and curated long weekends.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function CalendarPreview2027PrintPage() {
  return <HolidayCalendarPrintClient />;
}
