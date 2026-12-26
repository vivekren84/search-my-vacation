"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  PLANNER_BRAND_NAME,
  PLANNER_TAGLINE,
  RAAHI_DEPARTURE_CITIES,
  RAAHI_GUEST_FREE_RUN_LIMIT,
  RAAHI_MOODS,
  STAY_CATEGORY_OPTIONS,
  TRAVEL_MONTH_OPTIONS,
  type RaahiMoodId,
} from "@/config/raahi.config";
import {
  MEMBERSHIP_TIER_RANK,
  RAAHI_MEMBERSHIP_TIERS,
  type MembershipTierId,
} from "@/config/raahi-membership.config";
import type { EffectiveMembershipSummary } from "@/lib/raahi/membership-service";
import { journeyCanonicalImage } from "@/config/destination-images.config";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import { WishlistHeartButton } from "@/components/discovery/WishlistHeartButton";
import { computePartyMixFromMembers, getDefaultSelectedMemberIds } from "@/lib/customer-journeys/party-helpers";
import type { FamilyMemberRecord } from "@/lib/customer-journeys/types";
import type { TripFitResultItem } from "@/lib/raahi/types";
import Container from "@/components/layout/Container";

export interface RaahiPlannerExperienceProps {
  isModal?: boolean;
  onClose?: () => void;
}

export function RaahiPlannerExperience({ isModal = false, onClose }: RaahiPlannerExperienceProps = {}) {
  const router = useRouter();
  const { customer, preferences } = useCustomerAuth();
  const [activeView, setActiveView] = useState<"overview" | "planner">("overview");

  const handleClose = () => {
    if (onClose) {
      onClose();
    } else {
      router.push("/");
    }
  };

  const [selectedMoods, setSelectedMoods] = useState<RaahiMoodId[]>(["relax", "memory-makers"]);
  const [departureCity, setDepartureCity] = useState<string>("Chennai");
  const [travelMonth, setTravelMonth] = useState<string>("December");
  const [stayCategory, setStayCategory] = useState<string>("4-Star Premier");
  const [nights, setNights] = useState<number>(5);
  const [scopeFilter, setScopeFilter] = useState<"All" | "Domestic" | "International">("All");
  const [membershipSummary, setMembershipSummary] = useState<EffectiveMembershipSummary | null>(null);

  useEffect(() => {
    if (preferences?.preferredStayCategory) {
      setStayCategory(preferences.preferredStayCategory);
    }
  }, [preferences?.preferredStayCategory]);

  useEffect(() => {
    if (!customer) {
      setMembershipSummary(null);
      return;
    }
    fetch("/api/customer/membership", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && data.summary) {
          setMembershipSummary(data.summary);
        }
      })
      .catch(() => {});
  }, [customer]);

  // Guest party mix steppers
  const [guestAdults, setGuestAdults] = useState(2);
  const [guestChildren, setGuestChildren] = useState(0);
  const [guestSeniors, setGuestSeniors] = useState(0);

  // Authenticated Named Family Roster checkboxes (Self checked by default)
  const [familyMembers, setFamilyMembers] = useState<FamilyMemberRecord[]>([]);
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);

  const [results, setResults] = useState<TripFitResultItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [requiresAuth, setRequiresAuth] = useState(false);
  const [guestRunsRemaining, setGuestRunsRemaining] = useState<number | null>(
    RAAHI_GUEST_FREE_RUN_LIMIT
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!customer) {
      setFamilyMembers([]);
      setSelectedMemberIds([]);
      return;
    }
    setRequiresAuth(false);
    setGuestRunsRemaining(null);
    fetch("/api/customer/family-members", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && Array.isArray(data.members)) {
          setFamilyMembers(data.members);
          setSelectedMemberIds(getDefaultSelectedMemberIds(data.members));
        }
      })
      .catch(() => {});
  }, [customer]);

  function toggleMood(id: RaahiMoodId) {
    setSelectedMoods((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((m) => m !== id) : prev;
      }
      return prev.length >= 2 ? [prev[1], id] : [...prev, id];
    });
  }

  function toggleMember(id: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  }

  async function handleRunTripFit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setSaveMessage(null);
    setIsLoading(true);

    const mix =
      customer && familyMembers.length > 0
        ? computePartyMixFromMembers(familyMembers, selectedMemberIds)
        : { adults: guestAdults, children: guestChildren, seniors: guestSeniors };

    const totalAdults = Math.max(1, mix.adults + mix.seniors);

    try {
      const res = await fetch("/api/raahi/tripfit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          moods: selectedMoods,
          departureCity,
          travelMonth,
          nights,
          adults: totalAdults,
          children: mix.children,
          seniors: mix.seniors,
          scopeFilter,
        }),
      });
      const data = await res.json();

      if (res.status === 403 && data.requiresAuth) {
        setRequiresAuth(true);
        setGuestRunsRemaining(0);
        setErrorMessage(data.message);
        return;
      }

      if (!res.ok || !data.ok) {
        setErrorMessage(data.message || "Unable to calculate TripFit™ matches.");
        return;
      }

      setResults(Array.isArray(data.results) ? data.results : []);
      if (typeof data.guestRunsRemaining === "number") {
        setGuestRunsRemaining(data.guestRunsRemaining);
      }
    } catch {
      setErrorMessage("Network error running TripFit™.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSavePlan(selectedSlug?: string) {
    if (!customer) {
      setRequiresAuth(true);
      setErrorMessage("Sign in or create a free account to save your TripFit™ plan.");
      return;
    }
    setSaveMessage(null);
    const res = await fetch("/api/customer/raahi-plans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: `${travelMonth} ${nights}N ${PLANNER_BRAND_NAME} Explorer Plan (${stayCategory})`,
        moods: selectedMoods,
        departureCity,
        travelMonth,
        nights,
        selectedMemberIds,
        rankedResults: results.slice(0, 3),
        selectedDestinationSlug: selectedSlug,
      }),
    });
    if (res.ok) {
      setSaveMessage("Saved to your My Journeys workspace!");
    } else {
      setSaveMessage("Could not save plan right now.");
    }
  }

  return (
    <div className={`${isModal ? "" : "min-h-[80vh]"} bg-[#FFFDFC] text-[#2A211C] transition-colors dark:bg-[#0E0D0C] dark:text-[#F5EFEA]`}>
      {/* Hero Banner */}
      <section className="relative border-b border-[#e8d7bd] bg-[radial-gradient(circle_at_50%_0%,#f7dfb4,transparent_48%),#FFFDFC] py-10 sm:py-12 dark:border-white/10 dark:bg-[radial-gradient(circle_at_50%_0%,rgba(245,149,28,0.14),transparent_52%),#0E0D0C]">
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close Raahi"
          title="Close Raahi"
          className="absolute right-4 top-4 z-10 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#d9c4a4] bg-white/90 text-base font-bold text-[#2A211C] shadow-sm transition hover:bg-[#FFF8EE] dark:border-white/20 dark:bg-[#1E1A17] dark:text-[#F5EFEA] dark:hover:bg-[#2A2521]"
        >
          ✕
        </button>
        <Container variant="wide" className="px-4 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-[#F36523]">
            {PLANNER_BRAND_NAME} by Search My Vacation
          </p>
          <h1 className="mt-3 font-[family-name:var(--font-editorial)] text-4xl font-bold sm:text-5xl">
            {PLANNER_TAGLINE}
          </h1>
          <p className="mx-auto mt-3 max-w-2xl text-sm leading-7 text-[#5B3712] dark:text-white/75">
            Start with how you want to feel, when you can travel, and who is coming—{PLANNER_BRAND_NAME} ranks the best-fitting destinations with transparent pacing and feasibility advice before you book.
          </p>
        </Container>
      </section>

      <Container variant="wide" className="px-4 py-10 space-y-10">
        {activeView === "overview" ? (
          <section className="space-y-6">
            <div className="text-center max-w-2xl mx-auto">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F36523]">
                Choose How You Want to Plan
              </p>
              <h2 className="mt-2 font-[family-name:var(--font-editorial)] text-3xl font-bold">
                Compare {PLANNER_BRAND_NAME} Plans
              </h2>
              <p className="mt-2 text-sm text-[#5B3712] dark:text-white/75">
                Start free with {PLANNER_BRAND_NAME} Explorer, or unlock Compare Deals &amp; adjustable SMV booking credits with Trip Pass and Travel Club.
              </p>
            </div>

            {customer && membershipSummary && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e4d2b5] bg-[#FFF8EE] px-5 py-3 text-xs dark:border-white/10 dark:bg-[#1E1914]">
                <span>
                  Active Plan: <strong>{membershipSummary.activeTier.name}</strong>
                </span>
                <div className="flex flex-wrap items-center gap-4">
                  <span>
                    Compare Deals Left: <strong>{membershipSummary.dealAuditsRemaining}</strong>
                  </span>
                  <span>
                    Available SMV Credit:{" "}
                    <strong className="text-emerald-700 dark:text-emerald-400">
                      ₹{membershipSummary.availableCreditsInr.toLocaleString("en-IN")}
                    </strong>
                  </span>
                </div>
              </div>
            )}

            <div className="grid gap-6 md:grid-cols-3">
              {[
                RAAHI_MEMBERSHIP_TIERS.explorer_free,
                RAAHI_MEMBERSHIP_TIERS.blueprint_pass,
                RAAHI_MEMBERSHIP_TIERS.travel_club,
              ].map((tier) => {
                const activeTierId: MembershipTierId =
                  membershipSummary?.activeTier.id || "explorer_free";
                const isCurrent = Boolean(customer && activeTierId === tier.id);
                const canUpgradeTo =
                  MEMBERSHIP_TIER_RANK[tier.id] > MEMBERSHIP_TIER_RANK[activeTierId];

                return (
                <div
                  key={tier.id}
                  className={`flex flex-col rounded-3xl border p-6 shadow-sm ${
                    tier.id === "travel_club"
                      ? "border-[#F36523] bg-[#FFF8EE] dark:border-[#F5951C]/60 dark:bg-[#1E1914]"
                      : "border-[#e4d2b5] bg-white dark:border-white/10 dark:bg-[#161412]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                      {tier.name}
                    </h3>
                    {isCurrent && (
                      <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-2xl font-bold text-[#F36523]">{tier.billingLabel}</p>
                  <ul className="mt-4 flex-1 space-y-2 text-xs text-[#5B3712] dark:text-white/75">
                    {tier.highlights.map((h) => (
                      <li key={h}>• {h}</li>
                    ))}
                  </ul>
                  <div className="mt-6 flex flex-col gap-2">
                    {tier.id === "explorer_free" ? (
                      <button
                        type="button"
                        onClick={() => setActiveView("planner")}
                        className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027]"
                      >
                        Start Planning with Raahi Explorer
                      </button>
                    ) : (
                      <>
                        {canUpgradeTo && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose?.();
                              router.push(customer ? "/my-journeys?tab=membership" : "/login");
                            }}
                            className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027]"
                          >
                            {tier.id === "blueprint_pass" ? "Explore Trip Pass" : "Join Travel Club"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onClose?.();
                            router.push(
                              customer ? "/my-journeys?tab=membership#compare-deals" : "/deal-audit"
                            );
                          }}
                          className="w-full rounded-full border border-[#280336] py-2 text-xs font-bold uppercase tracking-wider text-[#280336] hover:bg-[#280336] hover:text-white dark:border-[#F5951C] dark:text-[#F5951C]"
                        >
                          Compare Deals
                        </button>
                      </>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </section>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setActiveView("overview")}
                className="text-xs font-bold uppercase tracking-wider text-[#F36523] hover:underline"
              >
                ← Back to Raahi Plans
              </button>
              <span className="text-xs text-[#5B3712] dark:text-white/70">
                Preferred Stay: <strong>{stayCategory}</strong>
              </span>
            </div>

        {/* Intake Form */}
        <form
          onSubmit={handleRunTripFit}
          className="rounded-3xl border border-[#e4d2b5] bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] sm:p-8 space-y-6"
        >
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-[family-name:var(--font-editorial)] text-2xl font-bold">
                1. Choose Your Mood &amp; Travel Window
              </h2>
              <p className="text-xs text-[#5B3712] dark:text-white/70">
                Select 1 or 2 feelings to guide your {PLANNER_BRAND_NAME} Explorer match.
              </p>
            </div>
            {!customer && guestRunsRemaining !== null && (
              <span className="inline-flex w-fit rounded-full bg-[#F5951C]/15 px-3.5 py-1 text-xs font-semibold text-[#F36523]">
                {guestRunsRemaining} free guest run{guestRunsRemaining === 1 ? "" : "s"} remaining
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {RAAHI_MOODS.map((mood) => {
              const active = selectedMoods.includes(mood.id);
              return (
                <button
                  key={mood.id}
                  type="button"
                  onClick={() => toggleMood(mood.id)}
                  className={`rounded-2xl border p-3.5 text-left transition ${
                    active
                      ? "border-[#F36523] bg-[#F36523]/10 shadow-sm"
                      : "border-[#e4d2b5] hover:border-[#F5951C] dark:border-white/15"
                  }`}
                >
                  <p className={`text-sm font-bold ${active ? "text-[#F36523]" : ""}`}>
                    {mood.label}
                  </p>
                  <p className="mt-1 text-[11px] leading-snug text-[#5B3712] dark:text-white/65">
                    {mood.hint}
                  </p>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-semibold">Departure City</label>
              <select
                value={departureCity}
                onChange={(e) => setDepartureCity(e.target.value)}
                className="w-full rounded-xl border border-[#e4d2b5] bg-white px-3.5 py-2.5 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
              >
                {RAAHI_DEPARTURE_CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Travel Month</label>
              <select
                value={travelMonth}
                onChange={(e) => setTravelMonth(e.target.value)}
                className="w-full rounded-xl border border-[#e4d2b5] bg-white px-3.5 py-2.5 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
              >
                {TRAVEL_MONTH_OPTIONS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Preferred Stay Category</label>
              <select
                value={stayCategory}
                onChange={(e) => setStayCategory(e.target.value)}
                className="w-full rounded-xl border border-[#e4d2b5] bg-white px-3.5 py-2.5 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
              >
                {STAY_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Duration (Nights)</label>
              <input
                type="number"
                min={2}
                max={14}
                value={nights}
                onChange={(e) => setNights(Number(e.target.value))}
                className="w-full rounded-xl border border-[#e4d2b5] bg-white px-3.5 py-2.5 text-sm dark:border-white/15 dark:bg-white/5"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Destination Scope</label>
              <select
                value={scopeFilter}
                onChange={(e) =>
                  setScopeFilter(e.target.value as "All" | "Domestic" | "International")
                }
                className="w-full rounded-xl border border-[#e4d2b5] bg-white px-3.5 py-2.5 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
              >
                <option value="All">All Curated Destinations</option>
                <option value="Domestic">Domestic (India)</option>
                <option value="International">International</option>
              </select>
            </div>
          </div>

          {/* Who is Travelling? */}
          <div className="border-t border-[#e4d2b5]/70 pt-5 dark:border-white/10">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#F36523] mb-3">
              2. Who is Travelling?
            </h3>
            {customer && familyMembers.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {familyMembers.map((m) => {
                  const checked = selectedMemberIds.includes(m.id);
                  return (
                    <label
                      key={m.id}
                      className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition ${
                        checked
                          ? "border-[#F36523] bg-[#F36523]/10 text-[#F36523] font-semibold"
                          : "border-[#e4d2b5] dark:border-white/15"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleMember(m.id)}
                        className="accent-[#F36523]"
                      />
                      <span>
                        {m.fullName} ({m.relation} • {m.ageGroup})
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-3 max-w-md">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Adults</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={guestAdults}
                    onChange={(e) => setGuestAdults(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#e4d2b5] bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Children</label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={guestChildren}
                    onChange={(e) => setGuestChildren(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#e4d2b5] bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Seniors (60+)</label>
                  <input
                    type="number"
                    min={0}
                    max={15}
                    value={guestSeniors}
                    onChange={(e) => setGuestSeniors(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#e4d2b5] bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                  />
                </div>
              </div>
            )}
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="font-semibold text-amber-900 dark:text-amber-200">
                {errorMessage}
              </span>
              {requiresAuth && (
                <Link
                  href="/login"
                  className="shrink-0 rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white"
                >
                  Sign In / Create Free Account
                </Link>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={isLoading}
              className="rounded-full bg-[#F36523] px-7 py-3 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-[#B72027] disabled:opacity-50"
            >
              {isLoading ? "Finding Your Best Fit..." : `Explore with ${PLANNER_BRAND_NAME}`}
            </button>
            {results.length > 0 && (
              <button
                type="button"
                onClick={() => handleSavePlan(results[0]?.slug)}
                className="rounded-full border border-[#280336] px-5 py-3 text-xs font-bold uppercase tracking-wider text-[#280336] hover:bg-[#280336] hover:text-white dark:border-[#F5951C] dark:text-[#F5951C]"
              >
                Save This Plan
              </button>
            )}
            {saveMessage && (
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {saveMessage}
              </span>
            )}
          </div>
        </form>

        {/* Ranked TripFit Results */}
        {results.length > 0 && (
          <section className="space-y-6" aria-label="TripFit Results">
            <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F36523]">
                  Explainable {PLANNER_BRAND_NAME} Score
                </p>
                <h2 className="mt-1 font-[family-name:var(--font-editorial)] text-3xl font-bold">
                  Top Destination Matches for {travelMonth} ({nights}N)
                </h2>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
              {results.map((item, idx) => {
                const img = journeyCanonicalImage(item.imageKey).heroImage;
                return (
                  <article
                    key={item.slug}
                    className="flex flex-col overflow-hidden rounded-3xl border border-[#e4d2b5] bg-white shadow-sm dark:border-white/10 dark:bg-[#161412]"
                  >
                    <div className="relative aspect-[16/10] bg-[#2A211C]">
                      <img src={img} alt={item.name} className="h-full w-full object-cover" />
                      <span className="absolute left-3 top-3 rounded-full bg-[#280336] px-3 py-1 text-xs font-bold text-white shadow">
                        #{idx + 1} • {item.raahiScore}/100 Fit
                      </span>
                      <div className="absolute right-3 top-3">
                        <WishlistHeartButton
                          slug={item.slug}
                          name={item.name}
                          regionLabel={item.regionLabel}
                          imageUrl={img}
                        />
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col p-6 space-y-4">
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5951C]">
                            {item.regionLabel}
                          </p>
                          <span className="rounded-full bg-[#F5951C]/15 px-2.5 py-0.5 text-[10px] font-semibold text-[#F36523]">
                            {item.seasonBadge}
                          </span>
                        </div>
                        <h3 className="mt-1 font-[family-name:var(--font-editorial)] text-2xl font-bold">
                          {item.name}
                        </h3>
                        <p className="mt-1 text-xs text-[#5B3712] dark:text-white/75">
                          Ideal Stay: {item.recommendedNightsLabel}
                        </p>
                      </div>

                      {/* Score Breakdown */}
                      <div className="grid grid-cols-3 gap-2 rounded-xl bg-[#FFF7EC] p-3 text-center text-[11px] dark:bg-white/5">
                        <div>
                          <p className="font-bold text-[#F36523]">{item.scoreBreakdown.moodAndPace}/35</p>
                          <p className="text-[#5B3712] dark:text-white/65">Mood &amp; Pace</p>
                        </div>
                        <div>
                          <p className="font-bold text-[#F36523]">{item.scoreBreakdown.seasonality}/35</p>
                          <p className="text-[#5B3712] dark:text-white/65">Season</p>
                        </div>
                        <div>
                          <p className="font-bold text-[#F36523]">{item.scoreBreakdown.familyFeasibility}/30</p>
                          <p className="text-[#5B3712] dark:text-white/65">Comfort</p>
                        </div>
                      </div>

                      <ul className="space-y-1.5 text-xs text-[#2A211C]/85 dark:text-white/80">
                        {item.whyItFits.map((reason) => (
                          <li key={reason}>• {reason}</li>
                        ))}
                      </ul>

                      {/* RAAHI-02 Two-Bucket Cost Clarity */}
                      {item.costEstimate && (
                        <div className="rounded-xl border border-[#e4d2b5] bg-[#FFFDF8] p-3 text-xs space-y-2 dark:border-white/10 dark:bg-black/25">
                          <div className="flex items-center justify-between">
                            <span className="font-bold uppercase tracking-wider text-[10px] text-[#ad762d] dark:text-[#F5951C]">
                              Two-Bucket Cost Clarity
                            </span>
                            <span className="text-[10px] text-[#5B3712]/80 dark:text-white/60">
                              {nights}N · {guestAdults + guestSeniors + guestChildren} pax
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#5B3712] dark:text-white/75">
                              All-In Curated Land Journey
                            </span>
                            <strong className="text-[#2A211C] dark:text-white">
                              ₹{item.costEstimate.landJourneyInrRange[0].toLocaleString("en-IN")} – ₹
                              {item.costEstimate.landJourneyInrRange[1].toLocaleString("en-IN")}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-[#5B3712] dark:text-white/75">
                              Indicative Flights / Train (at actuals)
                            </span>
                            <strong className="text-[#2A211C] dark:text-white">
                              ₹{item.costEstimate.indicativeFlightTrainInrRange[0].toLocaleString("en-IN")} – ₹
                              {item.costEstimate.indicativeFlightTrainInrRange[1].toLocaleString("en-IN")}
                            </strong>
                          </div>
                          <div className="flex items-center justify-between border-t border-[#e4d2b5]/60 pt-1.5 text-[11px] dark:border-white/10">
                            <span className="text-[#5B3712]/85 dark:text-white/70">
                              Est. Out-of-Pocket Buffer
                            </span>
                            <span className="font-semibold">
                              ~₹{item.costEstimate.outOfPocketBufferInr.toLocaleString("en-IN")}
                            </span>
                          </div>
                          <p className="text-[10px] leading-4 text-[#5B3712]/80 dark:text-white/60">
                            Includes stays, breakfast, private vehicle, tolls/permits &amp; 24×7 concierge.
                          </p>
                        </div>
                      )}

                      {item.feasibilityAdvisories.length > 0 && (
                        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                          <p className="font-bold">Feasibility Advisory:</p>
                          {item.feasibilityAdvisories.map((adv) => (
                            <p key={adv}>• {adv}</p>
                          ))}
                        </div>
                      )}

                      {/* Journey Designer + Raahi Hand-Off */}
                      <div className="mt-auto pt-3 border-t border-[#e4d2b5]/60 dark:border-white/10 flex flex-col gap-2">
                        <Link
                          href={`/journey-passport?destination=${encodeURIComponent(item.name)}&moods=${encodeURIComponent(selectedMoods.join(","))}&month=${encodeURIComponent(travelMonth)}&nights=${nights}&stay=${encodeURIComponent(stayCategory)}&source=raahi`}
                          onClick={() => onClose?.()}
                          className="w-full rounded-full bg-[#F36523] py-2.5 text-center text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027]"
                        >
                          Review with a Journey Designer →
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Raahi + Journey Designer Hybrid Strip */}
        <section className="rounded-3xl border border-[#e4d2b5] bg-white p-6 dark:border-white/10 dark:bg-[#161412] sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F36523]">
            {PLANNER_BRAND_NAME} + Journey Designer
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-editorial)] text-2xl font-bold">
            Smart clarity first, human judgement when it counts.
          </h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-[#e4d2b5]/70 p-4 dark:border-white/10">
              <p className="font-serif text-base font-bold">&ldquo;I don&apos;t know where to go.&rdquo;</p>
              <p className="mt-1 text-xs text-[#5B3712] dark:text-white/70">
                Start with mood, timing, and who is travelling—{PLANNER_BRAND_NAME} Explorer ranks the right possibilities.
              </p>
            </div>
            <div className="rounded-2xl border border-[#e4d2b5]/70 p-4 dark:border-white/10">
              <p className="font-serif text-base font-bold">&ldquo;Is this itinerary too hectic?&rdquo;</p>
              <p className="mt-1 text-xs text-[#5B3712] dark:text-white/70">
                {PLANNER_BRAND_NAME} checks transfer times and senior/kid comfort; our Journey Designers refine the route.
              </p>
            </div>
            <div className="rounded-2xl border border-[#e4d2b5]/70 p-4 dark:border-white/10">
              <p className="font-serif text-base font-bold">&ldquo;Check this hotel or quote.&rdquo;</p>
              <p className="mt-1 text-xs text-[#5B3712] dark:text-white/70">
                Send your shortlist to a Journey Designer directly for an honest human check before booking.
              </p>
            </div>
          </div>
        </section>
          </>
        )}
      </Container>
    </div>
  );
}
