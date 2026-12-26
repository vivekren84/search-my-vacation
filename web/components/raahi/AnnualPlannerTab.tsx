"use client";

import React, { useEffect, useState } from "react";
import { ANNUAL_QUARTERS, getPeakDestinationsForMonth } from "@/lib/raahi/annual-planner-helpers";
import type { AnnualQuarter, AnnualVacationBreak } from "@/lib/raahi/milestone4-types";
import { getDefaultSelectedMemberIds } from "@/lib/customer-journeys/party-helpers";
import type { FamilyMemberRecord } from "@/lib/customer-journeys/types";

interface AnnualPlannerTabProps {
  familyMembers: FamilyMemberRecord[];
}

export function AnnualPlannerTab({ familyMembers }: AnnualPlannerTabProps) {
  const [planId, setPlanId] = useState<string | undefined>(undefined);
  const [planYear] = useState<number>(new Date().getFullYear() + 1);
  const [breaks, setBreaks] = useState<AnnualVacationBreak[]>([]);
  const [sharedWithDesigner, setSharedWithDesigner] = useState(false);

  const [quarter, setQuarter] = useState<AnnualQuarter>("Q4 (Oct–Dec)");
  const [month, setMonth] = useState<string>("December");
  const [breakType, setBreakType] = useState<AnnualVacationBreak["breakType"]>("School Break");
  const [nights, setNights] = useState<number>(5);
  const [destinationSlug, setDestinationSlug] = useState<string>("kerala");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [notes, setNotes] = useState<string>("");

  // ACCT-06 Alert Preferences
  const [seasonalNotesOptIn, setSeasonalNotesOptIn] = useState(false);
  const [windowAlertsOptIn, setWindowAlertsOptIn] = useState(false);
  const [dndUnsubscribed, setDndUnsubscribed] = useState(false);

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    setSelectedMemberIds(getDefaultSelectedMemberIds(familyMembers));
  }, [familyMembers]);

  useEffect(() => {
    fetch("/api/customer/annual-planner", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && Array.isArray(data.plans) && data.plans.length > 0) {
          const p = data.plans[0];
          setPlanId(p.id);
          setBreaks(Array.isArray(p.breaks) ? p.breaks : []);
          setSharedWithDesigner(Boolean(p.shared_with_designer));
        }
      })
      .catch(() => {});

    fetch("/api/customer/alerts", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && data.preferences) {
          setSeasonalNotesOptIn(Boolean(data.preferences.seasonalNotesOptIn));
          setWindowAlertsOptIn(Boolean(data.preferences.windowAlertsOptIn));
          setDndUnsubscribed(Boolean(data.preferences.dndUnsubscribed));
        }
      })
      .catch(() => {});
  }, []);

  const quarterMeta = ANNUAL_QUARTERS.find((q) => q.quarter === quarter) || ANNUAL_QUARTERS[0];
  const peakOptions = getPeakDestinationsForMonth(month);

  function toggleMember(id: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    );
  }

  async function persistPlan(nextBreaks: AnnualVacationBreak[], share = sharedWithDesigner) {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/customer/annual-planner", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: planId,
          planYear,
          title: `${planYear} Annual Vacation Calendar`,
          breaks: nextBreaks,
          sharedWithDesigner: share,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok && data.plan) {
        setPlanId(data.plan.id);
        setSharedWithDesigner(Boolean(data.plan.shared_with_designer));
        setFeedback(
          share ? "Annual plan saved & shared with your Journey Designer!" : "Annual break saved."
        );
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleAddBreak(e: React.FormEvent) {
    e.preventDefault();
    const dest = peakOptions.find((d) => d.slug === destinationSlug) || peakOptions[0];
    const newBreak: AnnualVacationBreak = {
      id: `brk-${Date.now()}`,
      quarter,
      month,
      breakType,
      nights,
      destinationSlug: dest?.slug || destinationSlug,
      destinationName: dest?.name || destinationSlug,
      selectedMemberIds,
      notes: notes.trim(),
    };
    const next = [...breaks, newBreak];
    setBreaks(next);
    setNotes("");
    await persistPlan(next, sharedWithDesigner);
  }

  async function handleRemoveBreak(id: string) {
    const next = breaks.filter((b) => b.id !== id);
    setBreaks(next);
    await persistPlan(next, sharedWithDesigner);
  }

  async function handleSaveAlerts(nextSeasonal: boolean, nextWindow: boolean, nextDnd: boolean) {
    setSeasonalNotesOptIn(nextDnd ? false : nextSeasonal);
    setWindowAlertsOptIn(nextDnd ? false : nextWindow);
    setDndUnsubscribed(nextDnd);
    await fetch("/api/customer/alerts", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        seasonalNotesOptIn: nextSeasonal,
        windowAlertsOptIn: nextWindow,
        dndUnsubscribed: nextDnd,
      }),
    });
    setFeedback("Seasonal alert preferences updated.");
  }

  return (
    <div className="space-y-6">
      {/* Add Break Form */}
      <form
        onSubmit={handleAddBreak}
        className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] space-y-5"
      >
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
              {planYear} Annual Vacation Planner (12-Month Calendar)
            </h2>
            <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
              Map your family&apos;s long weekends and school breaks against peak seasonal windows.
            </p>
          </div>
          <button
            type="button"
            disabled={saving || breaks.length === 0}
            onClick={() => persistPlan(breaks, true)}
            className="rounded-full bg-[#280336] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#4A2062] disabled:opacity-50 dark:bg-[#F5951C] dark:text-[#0E0D0C]"
          >
            {sharedWithDesigner ? "✓ Shared with Journey Designer" : "Share Plan with Journey Designer"}
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-xs font-semibold">Quarter</label>
            <select
              value={quarter}
              onChange={(e) => {
                const q = e.target.value as AnnualQuarter;
                setQuarter(q);
                const meta = ANNUAL_QUARTERS.find((item) => item.quarter === q);
                if (meta) setMonth(meta.months[0]);
              }}
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
            >
              {ANNUAL_QUARTERS.map((q) => (
                <option key={q.quarter} value={q.quarter}>
                  {q.quarter}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[10px] text-[#F36523]">{quarterMeta.holidayCue}</p>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Month</label>
            <select
              value={month}
              onChange={(e) => {
                const m = e.target.value;
                setMonth(m);
                const peaks = getPeakDestinationsForMonth(m);
                if (peaks.length > 0) setDestinationSlug(peaks[0].slug);
              }}
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
            >
              {quarterMeta.months.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Break Type</label>
            <select
              value={breakType}
              onChange={(e) => setBreakType(e.target.value as AnnualVacationBreak["breakType"])}
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
            >
              <option value="Long Weekend">Long Weekend</option>
              <option value="School Break">School Break</option>
              <option value="Festive Break">Festive Break</option>
              <option value="Annual Milestone">Annual Milestone</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Peak Destination ({month})</label>
            <select
              value={destinationSlug}
              onChange={(e) => setDestinationSlug(e.target.value)}
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
            >
              {peakOptions.map((d) => (
                <option key={d.slug} value={d.slug}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Nights</label>
            <input
              type="number"
              min={2}
              max={14}
              value={nights}
              onChange={(e) => setNights(Number(e.target.value))}
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
            />
          </div>
        </div>

        {/* Per-Break Family Roster Checkboxes */}
        {familyMembers.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold">Who is joining this break?</p>
            <div className="flex flex-wrap gap-2">
              {familyMembers.map((m) => {
                const checked = selectedMemberIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs cursor-pointer ${
                      checked
                        ? "border-[#F36523] bg-[#F36523]/10 text-[#F36523] font-semibold"
                        : "border-[#2A211C]/15 dark:border-white/15"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMember(m.id)}
                      className="accent-[#F36523]"
                    />
                    <span>{m.fullName}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional note (e.g. Anniversary, kids exam break)"
            className="flex-1 min-w-[220px] rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027] disabled:opacity-50"
          >
            {saving ? "Saving..." : "+ Add to Annual Plan"}
          </button>
        </div>
        {feedback && <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">{feedback}</p>}
      </form>

      {/* 4-Quarter Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {ANNUAL_QUARTERS.map((q) => {
          const qBreaks = breaks.filter((b) => b.quarter === q.quarter);
          return (
            <div
              key={q.quarter}
              className="rounded-2xl border border-[#e4d2b5] bg-white p-5 dark:border-white/10 dark:bg-[#161412] space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-[family-name:var(--font-editorial)] text-lg font-bold">
                  {q.quarter}
                </h3>
                <span className="text-[11px] text-[#F36523] font-semibold">
                  {qBreaks.length} planned
                </span>
              </div>
              {qBreaks.length === 0 ? (
                <p className="text-xs text-[#2A211C]/60 dark:text-white/60">
                  No breaks mapped yet ({q.holidayCue}).
                </p>
              ) : (
                <div className="space-y-2">
                  {qBreaks.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-[#e4d2b5]/70 bg-[#FFFDFC] p-3 dark:border-white/10 dark:bg-white/5"
                    >
                      <div>
                        <p className="text-sm font-bold">
                          {b.destinationName} • {b.month} ({b.nights}N)
                        </p>
                        <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
                          {b.breakType}
                          {b.notes ? ` • ${b.notes}` : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveBreak(b.id)}
                        className="text-xs text-red-600 hover:underline dark:text-red-400"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* ACCT-06: Seasonal Travel Notes & Window Alerts */}
      <div className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] space-y-3">
        <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
          Seasonal Travel Notes &amp; Window Alerts
        </h2>
        <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
          Opt in to curated seasonal windows for your planned quarters—zero spam, unsubscribe anytime.
        </p>
        <div className="space-y-2 pt-1 text-xs">
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={seasonalNotesOptIn}
              onChange={(e) => handleSaveAlerts(e.target.checked, windowAlertsOptIn, false)}
              className="accent-[#F36523]"
            />
            <span>Receive curated Seasonal Travel Notes (via email)</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={windowAlertsOptIn}
              onChange={(e) => handleSaveAlerts(seasonalNotesOptIn, e.target.checked, false)}
              className="accent-[#F36523]"
            />
            <span>Notify me 60–90 days before peak booking windows for my planned breaks</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer text-red-700 dark:text-red-400">
            <input
              type="checkbox"
              checked={dndUnsubscribed}
              onChange={(e) => handleSaveAlerts(false, false, e.target.checked)}
              className="accent-red-600"
            />
            <span>Do Not Contact / Unsubscribe from all promotional &amp; seasonal outreach</span>
          </label>
        </div>
      </div>
    </div>
  );
}
