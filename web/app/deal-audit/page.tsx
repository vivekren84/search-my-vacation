import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import Container from "@/components/layout/Container";
import { DealAuditTab } from "@/components/raahi/DealAuditTab";

export const metadata = {
  title: "Deal Audit",
  description: "Submit an external travel quote for a 24-hour Journey Designer audit.",
};

export default function DealAuditPage() {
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
