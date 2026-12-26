import { Suspense } from "react";

import JourneyPassport from "@/components/journey-passport/JourneyPassport";
import { WelcomeMoment } from "@/components/journey-passport/JourneyPassportMoments";

export const metadata = {
  title: "Journey Passport",
  description: "Begin a thoughtfully designed journey with Search My Vacation.",
  alternates: { canonical: "/journey-passport" },
};

function JourneyPassportFallback() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FFFDFC] text-[#2A211C]">
      <main className="mx-auto w-full max-w-[88rem] flex-1 px-4 py-6 sm:px-6 lg:px-8" aria-label="Loading Journey Passport">
        <WelcomeMoment />
      </main>
    </div>
  );
}

export default function JourneyPassportPage() {
  return (
    <Suspense fallback={<JourneyPassportFallback />}>
      <JourneyPassport />
    </Suspense>
  );
}
