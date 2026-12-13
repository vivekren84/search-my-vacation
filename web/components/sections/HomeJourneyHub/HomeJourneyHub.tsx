"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import Container from "@/components/layout/Container";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import { JOURNEY_PASSPORT_LOCAL_KEY, JOURNEY_PASSPORT_SESSION_KEY } from "@/hooks/useJourneyPassport";

const MAX_DRAFT_AGE_MS = 24 * 60 * 60 * 1000;

export function HomeJourneyHub() {
  const { customer, preferences, wishlist, isLoading } = useCustomerAuth();
  const [hasPassportDraft, setHasPassportDraft] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(JOURNEY_PASSPORT_LOCAL_KEY) ?? sessionStorage.getItem(JOURNEY_PASSPORT_SESSION_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as { savedAt?: number; state?: { currentMoment?: string; completion?: string } };
      if (
        parsed?.state?.completion === "idle" &&
        parsed.state.currentMoment &&
        parsed.state.currentMoment !== "welcome" &&
        typeof parsed.savedAt === "number" &&
        Date.now() - parsed.savedAt <= MAX_DRAFT_AGE_MS
      ) {
        setHasPassportDraft(true);
      }
    } catch {
      /* ignore malformed storage */
    }
  }, []);

  if (isLoading) return null;

  if (!customer) {
    if (!hasPassportDraft) return null;
    return (
      <section
        aria-label="Resume your Journey Passport"
        className="border-b border-[#2A211C]/10 bg-[#FFFDFC] py-3 text-[#2A211C] transition-colors dark:border-white/10 dark:bg-[#141210] dark:text-[#F5EFEA]"
      >
        <Container variant="wide" className="px-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F5951C]/35 bg-[#F5951C]/10 px-5 py-3">
            <p className="text-sm font-medium">
              Your Journey Passport draft is saved and ready whenever you are.
            </p>
            <Link
              href="/journey-passport?resume=1"
              className="rounded-full bg-[#F5951C] px-4 py-2 text-xs font-bold text-[#2A211C] transition hover:bg-[#e88a13]"
            >
              Continue where I left off →
            </Link>
          </div>
        </Container>
      </section>
    );
  }

  const firstName = customer.fullName.split(" ")[0] || "Traveller";

  return (
    <section
      aria-label="Your Personal Travel Hub"
      className="border-b border-[#2A211C]/10 bg-[#FFFDFC] py-5 text-[#2A211C] transition-colors dark:border-white/10 dark:bg-[#141210] dark:text-[#F5EFEA]"
    >
      <Container variant="wide" className="px-4">
        <div className="flex flex-col gap-4 rounded-2xl border border-[#F36523]/25 bg-gradient-to-r from-[#280336]/[0.04] via-[#FFFDFC] to-[#F5951C]/[0.08] p-5 shadow-sm dark:border-[#F5951C]/25 dark:from-[#280336]/30 dark:via-[#161412] dark:to-[#F36523]/10 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F36523]">
              Your Personal Travel Hub
            </p>
            <h2 className="mt-1 font-[family-name:var(--font-editorial)] text-xl font-bold sm:text-2xl">
              Welcome back, {firstName}
            </h2>
            <p className="mt-0.5 text-xs text-[#2A211C]/75 dark:text-white/75">
              {wishlist.length > 0 ? `${wishlist.length} Saved Destination${wishlist.length === 1 ? "" : "s"} • ` : ""}
              {preferences
                ? `Default Profile: ${preferences.defaultPartyType} (${preferences.adultsCount} Adults${
                    preferences.childrenCount > 0 ? `, ${preferences.childrenCount} Children` : ""
                  }) • ${preferences.comfortTier}`
                : "Your saved journeys, family shortlist, and travel preferences are ready."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {hasPassportDraft ? (
              <Link
                href="/journey-passport?resume=1"
                className="rounded-full border border-[#F5951C] bg-[#F5951C]/15 px-4 py-2 text-xs font-bold text-[#2A211C] transition hover:bg-[#F5951C]/25 dark:border-[#F5951C] dark:text-[#F5EFEA]"
              >
                Continue where I left off →
              </Link>
            ) : customer.lastDraftRoute ? (
              <Link
                href={customer.lastDraftRoute}
                className="rounded-full border border-[#2A211C]/20 bg-white px-4 py-2 text-xs font-semibold text-[#2A211C] transition hover:border-[#F36523] hover:text-[#F36523] dark:border-white/20 dark:bg-white/5 dark:text-white"
              >
                Resume Draft
              </Link>
            ) : null}
            <Link
              href="/my-journeys"
              className="rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-[#B72027]"
            >
              Open My Journeys
            </Link>
          </div>
        </div>
      </Container>
    </section>
  );
}
