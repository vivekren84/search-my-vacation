import Link from "next/link";
import type { Metadata } from "next";
import PublicPage from "@/components/layout/PublicPage";
import { EditorialContinuation } from "@/components/discovery/EditorialCards";
import DestinationsExperience from "@/components/destinations/DestinationsExperience";

export const metadata: Metadata = {
  title: "Destinations",
  description: "Discover curated domestic and international destinations through the experience you hope to create.",
  alternates: { canonical: "/destinations" },
};

export default function DestinationsPage() {
  return (
    <PublicPage
      eyebrow="Destinations"
      title="Where could this journey take you?"
      intro="Begin with the feeling you hope to find. Your Journey Director will help identify the destination that best supports it."
    >
      <section className="pt-6 sm:pt-8 pb-0">
        <DestinationsExperience />
      </section>
      <section className="layout-container pb-6 pt-2">
        <div className="rounded-2xl border border-[#e4d2b5] bg-[#FAF7F1] px-6 py-4 text-sm text-[#2A211C] dark:border-white/10 dark:bg-[#161412] dark:text-[#F5EFEA]">
          <span className="font-semibold">Featured Regional Story:</span>{" "}
          <Link
            href="/traveller-stories/faith-family-and-the-colors-of-gujarat"
            className="font-bold text-[#F36523] underline underline-offset-4 hover:text-[#2A211C] dark:hover:text-white"
          >
            Faith, Family and the Colors of Gujarat →
          </Link>
        </div>
      </section>
      <EditorialContinuation
        eyebrow="A more personal beginning"
        title="Let the right destination follow the right conversation."
        copy="Share what matters to you, and your Journey Director will help find the possibility that fits."
        label="Find the journey that fits me"
      />
    </PublicPage>
  );
}
