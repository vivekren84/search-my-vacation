import type { Metadata } from "next";
import HolidayCalendarPreviewClient from "@/components/calendar/HolidayCalendarPreviewClient";

export const metadata: Metadata = {
  title: "2027 India Holiday & Travel Calendar (Preview) | Search My Vacation",
  description:
    "Interactive 2027 India Holiday & Travel Calendar preview with verified Central DoPT & State Gazette holidays, long weekends, and seasonal travel ideas.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function CalendarPreview2027Page() {
  return <HolidayCalendarPreviewClient />;
}
