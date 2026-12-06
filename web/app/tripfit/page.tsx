import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import { RaahiPlannerExperience } from "@/components/raahi/RaahiPlannerExperience";

export const metadata = {
  title: "TripFit™ Discovery",
  description: "Find the destination that fits your mood, timing, and family pace.",
};

export default function TripFitPage() {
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
