import { redirect } from "next/navigation";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import { RaahiPlannerExperience } from "@/components/raahi/RaahiPlannerExperience";
import { isRaahiPublicEnabled } from "@/config/raahi.config";

export const metadata = {
  title: "TripFit™ Discovery",
  description: "Find the destination that fits your mood, timing, and family pace.",
};

export default function TripFitPage() {
  if (!isRaahiPublicEnabled()) {
    redirect("/");
  }
  return (
    <>
      <Header />
      <main>
        <RaahiPlannerExperience />
      </main>
      <PublicFooter />
    </>
  );
}
