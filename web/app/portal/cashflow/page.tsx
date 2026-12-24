import type { Metadata } from "next";
import CashflowTrackerClient from "@/components/portal/CashflowTrackerClient";

export const metadata: Metadata = {
  title: "Cashflow & Foreseen Expenses",
  robots: { index: false, follow: false },
};

export default function PortalCashflowPage() {
  return <CashflowTrackerClient />;
}
