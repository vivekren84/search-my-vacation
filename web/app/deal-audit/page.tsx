import { redirect } from "next/navigation";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import Container from "@/components/layout/Container";
import { DealAuditTab } from "@/components/raahi/DealAuditTab";
import { isRaahiPublicEnabled } from "@/config/raahi.config";

export const metadata = {
  title: "Compare Deals",
  description: "Submit an external travel quote for a 24-hour Journey Designer comparison.",
};

export default function DealAuditPage() {
  if (!isRaahiPublicEnabled()) {
    redirect("/");
  }
  return (
    <>
      <Header />
      <main className="min-h-[75vh] bg-[#FFFDFC] py-10 text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
        <Container variant="wide" className="px-4">
          <DealAuditTab />
        </Container>
      </main>
      <PublicFooter />
    </>
  );
}
