import type { Metadata } from "next";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import HolidayCalendarPreviewClient from "@/components/calendar/HolidayCalendarPreviewClient";

export const metadata: Metadata = {
  title: "2027 India Holiday & Travel Calendar | Search My Vacation",
  description:
    "Plan your 2027 holidays across India with verified Central DoPT Gazetted holidays, major festivals, curated long weekends, and seasonal travel ideas.",
};

export default function Holidays2027Page() {
  return (
    <>
      <Header />
      <HolidayCalendarPreviewClient mode="live" />
      <PublicFooter />
    </>
  );
}
