import { redirect } from "next/navigation";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import { RaahiPlannerExperience } from "@/components/raahi/RaahiPlannerExperience";
import { isRaahiPublicEnabled } from "@/config/raahi.config";

export const metadata = {
  title: "Raahi TripFit™ Planner",
  description: "Mood-first trip discovery and feasibility intelligence by Search My Vacation.",
};

export default function PlanPage() {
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
