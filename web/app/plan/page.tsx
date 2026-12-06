import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import { RaahiPlannerExperience } from "@/components/raahi/RaahiPlannerExperience";

export const metadata = {
  title: "Raahi TripFit™ Planner",
  description: "Mood-first trip discovery and feasibility intelligence by Search My Vacation.",
};

export default function PlanPage() {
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
