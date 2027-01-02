"use client";

import React, { useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import SiteBrand from "@/components/brand/SiteBrand";
import { siteContact } from "@/config/contact.config";
import {
  buildMonthGrid2027,
  CENTRAL_GAZETTED_2027,
  formatMonthDayUtc,
  formatWeekdayShortUtc,
  getHolidaysForState2027,
  LONG_WEEKENDS_2027,
  MONTHLY_TRAVEL_IDEAS_2027,
  PAN_INDIA_FESTIVAL_HIGHLIGHTS_2027,
  type HolidayCategory,
  type HolidayEntry2027,
} from "@/lib/calendar/holidayCalendar2027";

type MobileTab = "long_weekends" | "by_month" | "holiday_list";

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const CATEGORY_LABELS: Record<HolidayCategory, string> = {
  central_gazetted: "All-India Gazetted",
  state_gazetted: "Regional Observance",
  central_restricted: "Major Festival / Regional",
};

function isDateInRange(isoDate: string, startDate: string, endDate: string): boolean {
  return isoDate >= startDate && isoDate <= endDate;
}

function getCategoryBadgeClasses(category: HolidayCategory): string {
  switch (category) {
    case "central_gazetted":
      return "bg-[#F36523] text-white border-[#F36523]";
    case "state_gazetted":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "central_restricted":
      return "bg-[#FDE7D6] text-[#9E3F12] border-[#F5951C]/40";
  }
}

export default function HolidayCalendarPreviewClient({
  mode = "preview",
}: {
  mode?: "preview" | "live";
}) {
  const isLive = mode === "live";
  const printHref = isLive ? "/holidays-2027/print" : "/calendar-preview-2027/print";
  const [includeRestricted, setIncludeRestricted] = useState<boolean>(true);
  const [mobileTab, setMobileTab] = useState<MobileTab>("by_month");
  const [activeMonth, setActiveMonth] = useState<number>(1);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [expandedAccordionMonth, setExpandedAccordionMonth] = useState<number>(1);
  const touchStartX = useRef<number | null>(null);

  const holidays = useMemo(
    () => getHolidaysForState2027("ALL", { includeRestricted }),
    [includeRestricted]
  );

  const holidaysByDate = useMemo(() => {
    const map = new Map<string, HolidayEntry2027[]>();
    for (const h of holidays) {
      const existing = map.get(h.date);
      if (existing) {
        existing.push(h);
      } else {
        map.set(h.date, [h]);
      }
    }
    return map;
  }, [holidays]);

  const holidaysByMonth = useMemo(() => {
    const map = new Map<number, HolidayEntry2027[]>();
    for (let m = 1; m <= 12; m++) {
      map.set(m, []);
    }
    for (const h of holidays) {
      const m = Number(h.date.slice(5, 7));
      map.get(m)?.push(h);
    }
    return map;
  }, [holidays]);

  const applicableLongWeekends = LONG_WEEKENDS_2027;

  const longWeekendDates = useMemo(() => {
    const set = new Set<string>();
    for (const lw of applicableLongWeekends) {
      const startDay = Number(lw.startDate.slice(8, 10));
      const endDay = Number(lw.endDate.slice(8, 10));
      const prefix = lw.startDate.slice(0, 8);
      for (let d = startDay; d <= endDay; d++) {
        set.add(`${prefix}${d < 10 ? `0${d}` : d}`);
      }
    }
    return set;
  }, [applicableLongWeekends]);

  const monthGrids = useMemo(() => {
    return MONTHLY_TRAVEL_IDEAS_2027.map((idea) => ({
      idea,
      cells: buildMonthGrid2027(idea.month),
      monthHolidays: holidaysByMonth.get(idea.month) ?? [],
    }));
  }, [holidaysByMonth]);

  const selectedDateDetails = useMemo(() => {
    if (!selectedDate) return null;
    const dayHolidays = holidaysByDate.get(selectedDate) ?? [];
    const matchingLongWeekends = applicableLongWeekends.filter((lw) =>
      isDateInRange(selectedDate, lw.startDate, lw.endDate)
    );
    const monthNum = Number(selectedDate.slice(5, 7));
    const idea = MONTHLY_TRAVEL_IDEAS_2027.find((m) => m.month === monthNum);
    return {
      isoDate: selectedDate,
      weekday: formatWeekdayShortUtc(selectedDate),
      formattedDate: formatMonthDayUtc(selectedDate),
      dayHolidays,
      matchingLongWeekends,
      idea,
    };
  }, [selectedDate, holidaysByDate, applicableLongWeekends]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const delta = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 48) return;
    if (delta < 0) {
      setActiveMonth((m) => (m === 12 ? 1 : m + 1));
    } else {
      setActiveMonth((m) => (m === 1 ? 12 : m - 1));
    }
  };

  const getDayPriorityCategory = (dayHolidays: HolidayEntry2027[]): HolidayCategory | null => {
    if (dayHolidays.some((h) => h.category === "central_gazetted")) return "central_gazetted";
    if (dayHolidays.some((h) => h.category === "state_gazetted")) return "state_gazetted";
    if (dayHolidays.some((h) => h.category === "central_restricted")) return "central_restricted";
    return null;
  };

  const renderMonthCard = (
    item: (typeof monthGrids)[number],
    isMobileSingle: boolean
  ) => {
    const { idea, cells, monthHolidays } = item;
    return (
      <article
        key={idea.month}
        className="flex flex-col overflow-hidden rounded-2xl border border-[#EADFD2] bg-white shadow-sm dark:border-white/10 dark:bg-[#161413]"
      >
        {/* Month Photo Banner */}
        <div className="relative h-24 w-full overflow-hidden bg-[#231F1D]">
          <Image
            src={idea.bannerImage}
            alt={`${idea.monthName} 2027 travel inspiration`}
            fill
            sizes="(max-width: 768px) 100vw, (max-width: 1280px) 50vw, 25vw"
            loading={isMobileSingle || idea.month <= 4 ? "eager" : "lazy"}
            quality={75}
            className="object-cover opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#231F1D]/85 via-[#231F1D]/25 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between px-4 pb-2.5">
            <h2 className="font-serif text-lg font-bold leading-tight text-white drop-shadow-sm">
              {idea.monthName}
            </h2>
            <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#231F1D]">
              {monthHolidays.length} {monthHolidays.length === 1 ? "holiday" : "holidays"}
            </span>
          </div>
        </div>

        {/* Sun - Sat Calendar Grid */}
        <div className="bg-white p-3 dark:bg-[#161413] sm:p-3.5">
          <div className="mb-1.5 grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_HEADERS.map((wd, idx) => (
              <div
                key={wd}
                className={`py-1 text-[11px] font-semibold ${
                  idx === 0 ? "text-[#F36523]" : "text-[#4A413B] dark:text-[#C8C0B8]"
                }`}
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              if (!cell.date || cell.dayOfMonth === null) {
                return (
                  <div
                    key={`empty-${idea.month}-${idx}`}
                    className={isMobileSingle ? "min-h-[44px]" : "min-h-[32px]"}
                  />
                );
              }

              const dayHols = holidaysByDate.get(cell.date) ?? [];
              const primaryCat = getDayPriorityCategory(dayHols);
              const isLongWeekend = longWeekendDates.has(cell.date);
              const isSelected = selectedDate === cell.date;
              const isInteractive = dayHols.length > 0 || isLongWeekend;

              let cellClasses =
                "relative flex flex-col items-center justify-center rounded-md text-xs font-semibold transition-colors ";
              cellClasses += isMobileSingle ? "min-h-[44px] text-sm " : "min-h-[32px] ";

              if (primaryCat === "central_gazetted") {
                cellClasses += "bg-[#F36523] text-white shadow-xs hover:bg-[#DF5616] ";
              } else if (primaryCat === "state_gazetted") {
                cellClasses +=
                  "bg-emerald-50 text-emerald-900 border border-emerald-300 hover:bg-emerald-100 ";
              } else if (primaryCat === "central_restricted") {
                cellClasses +=
                  "bg-[#FDE7D6] text-[#8E370D] border border-[#F5951C]/40 hover:bg-[#FAD6BA] dark:bg-[#F5951C]/20 dark:text-[#F9C06B] dark:border-[#F5951C]/40 ";
              } else if (isLongWeekend) {
                cellClasses +=
                  "bg-[#FFF9F0] text-[#231F1D] border border-[#F5951C] hover:bg-[#FFF0D9] dark:bg-[#1E1B1A] dark:text-[#FAF7F1] dark:border-[#F5951C]/80 ";
              } else if (cell.isWeekend) {
                cellClasses += "text-[#6E6259] hover:bg-[#FAF7F1] dark:text-[#9E968E] dark:hover:bg-white/5 ";
              } else {
                cellClasses += "text-[#231F1D] hover:bg-[#FAF7F1] dark:text-[#EFE9E2] dark:hover:bg-white/5 ";
              }

              if (isSelected) {
                cellClasses += " ring-2 ring-[#231F1D] ring-offset-1 ";
              }

              const titleText =
                dayHols.map((h) => h.name).join(" • ") ||
                (isLongWeekend ? "Long Weekend Window" : undefined);

              return (
                <button
                  key={cell.date}
                  type="button"
                  onClick={() => setSelectedDate(cell.date)}
                  title={titleText}
                  aria-label={`${formatMonthDayUtc(cell.date)} 2027${
                    titleText ? `: ${titleText}` : ""
                  }`}
                  className={cellClasses}
                >
                  <span>{cell.dayOfMonth}</span>
                  {isLongWeekend && (
                    <span
                      aria-hidden="true"
                      className={`absolute top-0.5 right-1 text-[8px] leading-none ${
                        primaryCat === "central_gazetted" ? "text-[#FFF4E0]" : "text-[#F5951C]"
                      }`}
                    >
                      ★
                    </span>
                  )}
                  {isInteractive && dayHols.length > 1 && (
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 h-1 w-1 rounded-full ${
                        primaryCat === "central_gazetted" ? "bg-white" : "bg-[#F36523]"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Month Travel Idea Footer */}
        <div className="mt-auto border-t border-[#F1E7DB] bg-[#FFF8F0] px-3.5 py-2.5 dark:border-white/10 dark:bg-[#1E1B1A]">
          <p className="flex items-start gap-1.5 text-xs leading-snug text-[#3B322C] dark:text-[#D4CCC4]">
            <span aria-hidden="true" className="mt-0.5 shrink-0 text-[#F36523]">
              <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 010-5 2.5 2.5 0 010 5z" />
              </svg>
            </span>
            <span>
              <strong className="font-semibold text-[#231F1D] dark:text-white">Travel Idea:</strong>{" "}
              {idea.headline} — {idea.destinations}
            </span>
          </p>
        </div>
      </article>
    );
  };

  const activeMonthGrid = monthGrids[activeMonth - 1];

  return (
    <div className="min-h-screen bg-[#FAF7F1] pb-24 text-[#231F1D] transition-colors duration-200 dark:bg-[#0E0D0C] dark:text-[#FAF7F1] md:pb-0">
      {/* Sleek Dark Charcoal Top Brand Bar (Preview Sandbox Only) */}
      {!isLive && (
        <header className="border-b border-[#382E29] bg-[#231F1D] text-[#FAF7F1]">
          <div className="mx-auto flex max-w-[86rem] flex-col gap-3 px-4 py-3.5 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="w-[210px] sm:w-[250px]">
                <SiteBrand variant="header" surface="dark" linked={true} preload={true} />
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#F5951C]/45 bg-[#F5951C]/15 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#F9C06B]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F5951C]" />
                Preview Sandbox — Not Yet Linked on Live Site
              </span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 lg:justify-end">
              <p className="text-xs italic text-[#F5EDE4] sm:text-sm">
                &ldquo;More than a trip, It’s an Experience.&rdquo;
              </p>
              <Link
                href={printHref}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#F36523] px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#DF5616]"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6v-8z"
                  />
                </svg>
                Print / Download PDF
              </Link>
            </div>
          </div>
        </header>
      )}

      {/* Bright Golden Horizon Hero Banner matching Reference Poster */}
      <section className="relative border-b border-[#EADFD2] bg-gradient-to-b from-[#FFF5E8] via-[#FAF7F1] to-[#FAF7F1] dark:border-white/10 dark:from-[#1A1612] dark:via-[#0E0D0C] dark:to-[#0E0D0C]">
        <div className="relative mx-auto max-w-[86rem] px-4 pt-6 pb-5 text-center sm:px-6">
          {isLive && (
            <Link
              href="/"
              aria-label="Close calendar view"
              title="Close calendar view"
              className="absolute top-4 right-4 inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#EADFD2] bg-white text-sm font-bold text-[#231F1D] shadow-xs transition hover:border-[#F36523] hover:bg-[#F36523] hover:text-white dark:border-white/15 dark:bg-[#161413] dark:text-[#FAF7F1] dark:hover:border-[#F36523] dark:hover:bg-[#F36523] sm:right-6"
            >
              ✕
            </Link>
          )}
          <p className="font-serif text-4xl font-extrabold tracking-[0.08em] text-[#D88218] dark:text-[#F5951C] sm:text-5xl">
            2027
          </p>
          <div className="mt-2 inline-block rounded-full bg-gradient-to-r from-[#F36523] via-[#F58220] to-[#F36523] px-6 py-2 shadow-sm">
            <h1 className="font-serif text-base font-bold uppercase tracking-[0.12em] text-white sm:text-xl">
              India Holiday &amp; Travel Calendar
            </h1>
          </div>
          <p className="mt-2.5 text-xs text-[#5E524A] dark:text-[#C8C0B8] sm:text-sm">
            Pan-India Central Government (DoPT) Gazetted Holidays, Major Festivals &amp; Curated Long Weekends{" "}
            <span className="text-xs">(DoPT OM F. No. 12/2/2023-JCA)</span>
          </p>

          {/* Dark Charcoal Feature Strip */}
          <div className="mx-auto mt-4 flex max-w-4xl flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-xl bg-[#231F1D] px-4 py-2.5 text-xs font-medium text-[#FAF7F1] shadow-xs dark:border dark:border-white/10 dark:bg-[#161413]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#F36523]" />
              All India Holidays
            </span>
            <span className="hidden text-[#6D6159] sm:inline">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#FDE7D6]" />
              Major Festivals
            </span>
            <span className="hidden text-[#6D6159] sm:inline">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[#F5951C]">★</span>
              Long Weekends
            </span>
            <span className="hidden text-[#6D6159] sm:inline">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#FDE7D6]" />
              Monthly Travel Ideas
            </span>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-[86rem] px-4 pt-5 pb-12 sm:px-6">
        {/* Compact Legend & Restricted Toggle Bar */}
        <section className="mb-6 flex flex-col gap-3 rounded-2xl border border-[#EADFD2] bg-white px-4 py-3 shadow-xs dark:border-white/10 dark:bg-[#161413] sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#4A413B] dark:text-[#D4CCC4]">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-3.5 w-3.5 rounded-sm bg-[#F36523]" />
              All-India Gazetted Holiday
            </span>
            {includeRestricted && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="h-3.5 w-3.5 rounded-sm border border-[#F5951C]/50 bg-[#FDE7D6] dark:bg-[#F5951C]/25" />
                Major Festival / Restricted
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="font-bold text-[#F5951C]">★</span>
              Long Weekend Window
            </span>
            <span className="italic text-[#6E6259] dark:text-[#9E968E]">* Lunar dates subject to moon sighting</span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-full border border-[#EADFD2] bg-[#FAF7F1] px-3.5 py-1 text-xs font-semibold text-[#231F1D] dark:border-white/10 dark:bg-[#1E1B1A] dark:text-[#FAF7F1]">
              <input
                type="checkbox"
                checked={includeRestricted}
                onChange={(e) => setIncludeRestricted(e.target.checked)}
                className="h-4 w-4 accent-[#F36523]"
              />
              Show Major Festivals / Restricted
            </label>
            {isLive && (
              <Link
                href={printHref}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#F36523] px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#DF5616]"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6v-8z"
                  />
                </svg>
                Print / Download PDF
              </Link>
            )}
          </div>
        </section>

        {/* MOBILE VIEW (360px - 767px): Segmented Tabs */}
        <section className="md:hidden">
          <div
            role="tablist"
            aria-label="Calendar mobile views"
            className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-[#EADFD2] bg-white p-1 dark:border-white/10 dark:bg-[#161413]"
          >
            {(
              [
                { id: "long_weekends", label: "Long Weekends" },
                { id: "by_month", label: "By Month" },
                { id: "holiday_list", label: "Holiday List" },
              ] as const
            ).map((tab) => {
              const active = mobileTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setMobileTab(tab.id)}
                  className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition ${
                    active ? "bg-[#F36523] text-white shadow-xs" : "text-[#4A413B] dark:text-[#C8C0B8]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {mobileTab === "by_month" && activeMonthGrid && (
            <div onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd} className="space-y-4">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#EADFD2] bg-white px-2 py-1.5 dark:border-white/10 dark:bg-[#161413]">
                <button
                  type="button"
                  onClick={() => setActiveMonth((m) => (m === 1 ? 12 : m - 1))}
                  className="min-h-[44px] min-w-[76px] rounded-lg px-3 text-xs font-semibold text-[#231F1D] hover:bg-[#FAF7F1] dark:text-[#FAF7F1] dark:hover:bg-white/5"
                >
                  &lsaquo; Prev
                </button>
                <span className="font-serif text-base font-bold">
                  {activeMonthGrid.idea.monthName} 2027
                </span>
                <button
                  type="button"
                  onClick={() => setActiveMonth((m) => (m === 12 ? 1 : m + 1))}
                  className="min-h-[44px] min-w-[76px] rounded-lg px-3 text-xs font-semibold text-[#231F1D] hover:bg-[#FAF7F1] dark:text-[#FAF7F1] dark:hover:bg-white/5"
                >
                  Next &rsaquo;
                </button>
              </div>

              {renderMonthCard(activeMonthGrid, true)}

              <div className="rounded-2xl border border-[#EADFD2] bg-white p-4 dark:border-white/10 dark:bg-[#161413]">
                <h3 className="font-serif text-base font-bold">
                  {activeMonthGrid.idea.monthName} Holidays
                </h3>
                {activeMonthGrid.monthHolidays.length === 0 ? (
                  <p className="mt-2 text-xs text-[#6E6259] dark:text-[#9E968E]">
                    No gazetted or restricted holidays recorded for this filter in{" "}
                    {activeMonthGrid.idea.monthName}.
                  </p>
                ) : (
                  <ul className="mt-3 space-y-2.5">
                    {activeMonthGrid.monthHolidays.map((h) => (
                      <li key={h.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedDate(h.date)}
                          className="flex min-h-[44px] w-full items-center justify-between gap-3 rounded-xl border border-[#F1E7DB] bg-[#FAF7F1] px-3 py-2 text-left dark:border-white/10 dark:bg-[#1E1B1A]"
                        >
                          <div>
                            <p className="text-xs font-semibold text-[#231F1D] dark:text-[#FAF7F1]">
                              {h.name}
                              {h.isLunarTentative ? " *" : ""}
                            </p>
                            <p className="text-[11px] text-[#6E6259] dark:text-[#B8B0A8]">
                              {formatMonthDayUtc(h.date)} ({formatWeekdayShortUtc(h.date)})
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClasses(
                              h.category
                            )}`}
                          >
                            {CATEGORY_LABELS[h.category]}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {mobileTab === "long_weekends" && (
            <div className="space-y-3">
              {applicableLongWeekends.map((lw) => (
                <div
                  key={lw.id}
                  className="rounded-2xl border border-[#F5951C]/50 bg-white p-4 shadow-xs dark:border-[#F5951C]/35 dark:bg-[#161413]"
                >
                  <div className="flex flex-col gap-1.5">
                    <p className="text-xs font-bold text-[#F36523]">
                      ★ {lw.spanLabel} ({lw.totalDays} Days)
                    </p>
                    <h3 className="font-serif text-base font-bold text-[#231F1D] dark:text-[#FAF7F1]">{lw.occasion}</h3>
                    <span
                      className={`inline-block w-fit max-w-full whitespace-normal break-words rounded-lg px-2.5 py-1 text-[11px] font-semibold leading-snug ${
                        lw.leaveType === "no_leave"
                          ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                          : "bg-[#FDE7D6] text-[#9E3F12] dark:bg-[#F5951C]/20 dark:text-[#F9C06B]"
                      }`}
                    >
                      {lw.leaveSummary}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-[#5E524A] dark:text-[#B8B0A8]">Applicable: {lw.applicability}</p>
                  <button
                    type="button"
                    onClick={() => setSelectedDate(lw.startDate)}
                    className="mt-3 min-h-[40px] rounded-full border border-[#F36523]/45 px-3.5 py-1.5 text-xs font-semibold text-[#F36523]"
                  >
                    Inspect Window
                  </button>
                </div>
              ))}
            </div>
          )}

          {mobileTab === "holiday_list" && (
            <div className="space-y-2.5">
              {monthGrids.map(({ idea, monthHolidays }) => {
                const isOpen = expandedAccordionMonth === idea.month;
                return (
                  <div
                    key={idea.month}
                    className="overflow-hidden rounded-2xl border border-[#EADFD2] bg-white dark:border-white/10 dark:bg-[#161413]"
                  >
                    <button
                      type="button"
                      onClick={() => setExpandedAccordionMonth(isOpen ? 0 : idea.month)}
                      className="flex min-h-[48px] w-full items-center justify-between px-4 py-3 text-left"
                    >
                      <span className="font-serif text-base font-bold">{idea.monthName} 2027</span>
                      <span className="text-xs font-semibold text-[#F36523]">
                        {monthHolidays.length} {isOpen ? "▲" : "▼"}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="border-t border-[#F1E7DB] px-4 py-3 dark:border-white/10">
                        {monthHolidays.length === 0 ? (
                          <p className="text-xs text-[#6E6259] dark:text-[#9E968E]">
                            No holidays under the current filter.
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {monthHolidays.map((h) => (
                              <li
                                key={h.id}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <button
                                  type="button"
                                  onClick={() => setSelectedDate(h.date)}
                                  className="text-left font-medium text-[#231F1D] underline-offset-2 hover:underline dark:text-[#FAF7F1]"
                                >
                                  {formatMonthDayUtc(h.date)} ({formatWeekdayShortUtc(h.date)}) —{" "}
                                  {h.name}
                                  {h.isLunarTentative ? " *" : ""}
                                </button>
                                <span
                                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClasses(
                                    h.category
                                  )}`}
                                >
                                  {CATEGORY_LABELS[h.category]}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* DESKTOP / COMPACT LAPTOP / TABLET VIEW (>= 768px) */}
        <div className="hidden md:block">
          {/* 2x6 Tablet | 3x4 Compact Laptop | 4x3 Desktop */}
          <section className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
            {monthGrids.map((item) => renderMonthCard(item, false))}
          </section>

          {/* 3-Column Bottom Summary Cards matching Reference Poster */}
          <section className="mt-8 grid gap-5 lg:grid-cols-3">
            {/* Card 1: All India Holidays (Gazetted) */}
            <div className="overflow-hidden rounded-2xl border border-[#EADFD2] bg-[#FFFDF9] shadow-xs dark:border-white/10 dark:bg-[#161413]">
              <div className="bg-gradient-to-r from-[#F7B98A] to-[#F39C62] px-4 py-2.5 text-center dark:from-[#F36523]/90 dark:to-[#F5951C]/90">
                <h2 className="font-serif text-base font-bold text-[#231F1D] dark:text-white">
                  All India Holidays (Gazetted)
                </h2>
              </div>
              <ul className="divide-y divide-[#F3EAE0] px-4 py-2 text-xs dark:divide-white/10">
                {CENTRAL_GAZETTED_2027.map((h) => (
                  <li key={h.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedDate(h.date)}
                      className="flex w-full items-center justify-between gap-2 py-1.5 text-left hover:text-[#F36523]"
                    >
                      <span className="w-16 shrink-0 font-bold text-[#231F1D] dark:text-[#FAF7F1]">
                        {formatMonthDayUtc(h.date)}
                      </span>
                      <span className="flex-1 text-[#4A413B] dark:text-[#C8C0B8]">
                        {h.name}
                        {h.isLunarTentative ? "*" : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            {/* Card 2: Major Festivals & Regional Celebrations (Pan-India) */}
            <div className="overflow-hidden rounded-2xl border border-[#EADFD2] bg-[#FFFDF9] shadow-xs dark:border-white/10 dark:bg-[#161413]">
              <div className="bg-gradient-to-r from-[#F7B98A] to-[#F39C62] px-4 py-2.5 text-center dark:from-[#F36523]/90 dark:to-[#F5951C]/90">
                <h2 className="font-serif text-base font-bold text-[#231F1D] dark:text-white">
                  Major Festivals &amp; Regional Celebrations
                </h2>
              </div>
              <div className="divide-y divide-[#F3EAE0] px-4 py-2 text-xs dark:divide-white/10">
                {PAN_INDIA_FESTIVAL_HIGHLIGHTS_2027.map((grp) => (
                  <div key={grp.region} className="py-2">
                    <p className="font-bold text-[#231F1D] dark:text-[#FAF7F1]">{grp.region}</p>
                    <p className="mt-0.5 leading-relaxed text-[#4A413B] dark:text-[#C8C0B8]">
                      {grp.items.map((e) => `${e.name} (${e.dateLabel})`).join(" · ")}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Card 3: Long Weekend Getaways */}
            <div className="overflow-hidden rounded-2xl border border-[#EADFD2] bg-[#FFFDF9] shadow-xs dark:border-white/10 dark:bg-[#161413]">
              <div className="bg-gradient-to-r from-[#F7B98A] to-[#F39C62] px-4 py-2.5 text-center dark:from-[#F36523]/90 dark:to-[#F5951C]/90">
                <h2 className="font-serif text-base font-bold text-[#231F1D] dark:text-white">
                  Long Weekend Getaways
                </h2>
              </div>
              <ul className="divide-y divide-[#F3EAE0] px-4 py-2 text-xs dark:divide-white/10">
                {applicableLongWeekends.map((lw) => (
                  <li key={lw.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedDate(lw.startDate)}
                      className="flex w-full flex-col py-2 text-left hover:text-[#F36523]"
                    >
                      <span className="font-bold text-[#231F1D] dark:text-[#FAF7F1]">
                        ★ {lw.spanLabel} ({lw.totalDays} days) — {lw.occasion}
                      </span>
                      <span className="mt-0.5 text-[#5E524A] dark:text-[#B8B0A8]">
                        {lw.leaveSummary} · {lw.applicability}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Full All-India Schedule Table */}
          <section className="mt-8 rounded-2xl border border-[#EADFD2] bg-white p-6 shadow-xs dark:border-white/10 dark:bg-[#161413]">
            <h2 className="font-serif text-xl font-bold text-[#231F1D] dark:text-[#FAF7F1]">
              All-India Holiday Schedule (2027)
            </h2>
            <p className="mt-1 text-xs text-[#5E524A] dark:text-[#B8B0A8]">
              Showing {holidays.length} verified Pan-India entries. Dates marked with * are
              lunar-tentative and subject to moon sighting.
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[#EADFD2] bg-[#FAF7F1] text-xs uppercase tracking-wider text-[#5E524A] dark:border-white/10 dark:bg-[#1E1B1A] dark:text-[#C8C0B8]">
                    <th className="px-3 py-2.5 font-semibold">Date</th>
                    <th className="px-3 py-2.5 font-semibold">Day</th>
                    <th className="px-3 py-2.5 font-semibold">Holiday</th>
                    <th className="px-3 py-2.5 font-semibold">Type</th>
                    <th className="px-3 py-2.5 font-semibold">Gazette / Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1E7DB] dark:divide-white/10">
                  {holidays.map((h) => (
                    <tr
                      key={h.id}
                      onClick={() => setSelectedDate(h.date)}
                      className="cursor-pointer transition hover:bg-[#FAF7F1] dark:hover:bg-white/5"
                    >
                      <td className="whitespace-nowrap px-3 py-2.5 font-medium">
                        {formatMonthDayUtc(h.date)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#5E524A] dark:text-[#B8B0A8]">
                        {formatWeekdayShortUtc(h.date)}
                      </td>
                      <td className="px-3 py-2.5 font-medium">
                        {h.name}
                        {h.isLunarTentative ? " *" : ""}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <span
                          className={`inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${getCategoryBadgeClasses(
                            h.category
                          )}`}
                        >
                          {CATEGORY_LABELS[h.category]}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[#6E6259] dark:text-[#9E968E]">
                        {[h.gazetteRef, h.notes].filter(Boolean).join(" — ") || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </main>

      {/* Dark Charcoal Footer Band (Preview Sandbox Only) */}
      {!isLive && (
        <footer className="border-t border-[#382E29] bg-[#231F1D] px-4 py-6 text-center text-[#FAF7F1]">
          <p className="font-serif text-base italic text-[#F5951C]">
            More than a trip, It’s an Experience.
          </p>
          <p className="mt-1.5 text-xs text-[#E2D6CA]">
            www.searchmyvacation.com &nbsp;|&nbsp; {siteContact.email} &nbsp;|&nbsp;{" "}
            {siteContact.phoneDisplay}
          </p>
        </footer>
      )}

      {isLive && (
        <div className="mx-auto mt-6 max-w-6xl px-4 pb-8 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EADFD2] bg-white p-5 dark:border-white/10 dark:bg-[#161413]">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#F36523]">
                Ready to plan around these dates?
              </p>
              <p className="mt-1 text-sm text-[#5E524A] dark:text-[#B8B0A8]">
                Browse 45+ domestic &amp; international destinations or share your preferred window with our Journey Directors.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/travel-inspiration/weekend-getaways-from-chennai"
                className="inline-flex min-h-[42px] items-center rounded-full border border-[#EADFD2] bg-[#FAF7F1] px-5 py-2 text-xs font-semibold text-[#231F1D] transition hover:border-[#F5951C] dark:border-white/15 dark:bg-white/5 dark:text-[#FAF7F1]"
              >
                Weekend Getaways from Chennai →
              </Link>
              <Link
                href="/destinations"
                className="inline-flex min-h-[42px] items-center rounded-full border border-[#F5951C] px-5 py-2 text-xs font-semibold text-[#231F1D] transition hover:bg-[#F5951C]/15 dark:text-[#FAF7F1]"
              >
                Explore 45+ destinations we customise →
              </Link>
              <Link
                href="/journey-passport"
                className="inline-flex min-h-[42px] items-center rounded-full bg-[#F36523] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#DF5616]"
              >
                Plan My Experience →
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Date / Holiday Detail Modal Drawer */}
      {selectedDateDetails && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Details for ${selectedDateDetails.formattedDate} 2027`}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          onClick={() => setSelectedDate(null)}
        >
          <div
            className="w-full max-w-lg rounded-t-2xl border border-[#EADFD2] bg-[#FAF7F1] p-5 text-[#231F1D] shadow-2xl dark:border-white/10 dark:bg-[#161413] dark:text-[#FAF7F1] sm:rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#F36523]">
                  {selectedDateDetails.weekday}, {selectedDateDetails.formattedDate}, 2027
                </p>
                <h3 className="mt-1 font-serif text-xl font-bold">
                  {selectedDateDetails.dayHolidays[0]?.name ??
                    selectedDateDetails.matchingLongWeekends[0]?.occasion ??
                    "2027 Calendar Date"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDate(null)}
                aria-label="Close date details"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#EADFD2] bg-white text-sm font-semibold hover:bg-[#FFF8F0] dark:border-white/15 dark:bg-[#1E1B1A] dark:text-[#FAF7F1] dark:hover:bg-white/10"
              >
                ✕
              </button>
            </div>

            {selectedDateDetails.dayHolidays.length > 0 && (
              <div className="mt-4 space-y-2.5">
                {selectedDateDetails.dayHolidays.map((h) => (
                  <div
                    key={h.id}
                    className="rounded-xl border border-[#EADFD2] bg-white p-3 dark:border-white/10 dark:bg-[#1E1B1A]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-sm font-semibold">
                        {h.name}
                        {h.isLunarTentative ? " *" : ""}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${getCategoryBadgeClasses(
                          h.category
                        )}`}
                      >
                        {CATEGORY_LABELS[h.category]}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-[#5E524A] dark:text-[#B8B0A8]">
                      Source: {h.gazetteRef ?? "DoPT OM F. No. 12/2/2023-JCA"}
                    </p>
                    {h.isLunarTentative && (
                      <p className="mt-1 text-[11px] italic text-[#9E3F12] dark:text-[#F9C06B]">
                        *Subject to moon sighting
                      </p>
                    )}
                    {h.notes && <p className="mt-1 text-xs text-[#6E6259] dark:text-[#9E968E]">{h.notes}</p>}
                  </div>
                ))}
              </div>
            )}

            {selectedDateDetails.matchingLongWeekends.length > 0 && (
              <div className="mt-3 space-y-2">
                {selectedDateDetails.matchingLongWeekends.map((lw) => (
                  <div
                    key={lw.id}
                    className="rounded-xl border border-[#F5951C]/60 bg-[#FFF8EE] p-3 dark:border-[#F5951C]/40 dark:bg-[#1E1B1A]"
                  >
                    <p className="text-xs font-bold text-[#F36523]">
                      ★ Long Weekend Window: {lw.spanLabel} ({lw.totalDays} Days)
                    </p>
                    <p className="mt-0.5 text-xs text-[#231F1D] dark:text-[#FAF7F1]">
                      {lw.leaveSummary} · {lw.applicability}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {selectedDateDetails.idea && (
              <div className="mt-3 rounded-xl border border-[#EADFD2] bg-white p-3 dark:border-white/10 dark:bg-[#1E1B1A]">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#F36523]">
                  {selectedDateDetails.idea.monthName} Travel Idea
                </p>
                <p className="mt-0.5 text-sm font-semibold">
                  {selectedDateDetails.idea.headline} — {selectedDateDetails.idea.destinations}
                </p>
                <p className="mt-1 text-xs text-[#5E524A] dark:text-[#B8B0A8]">
                  {selectedDateDetails.idea.ideaText}
                </p>
              </div>
            )}

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              {isLive ? (
                <>
                  <Link
                    href="/destinations"
                    className="inline-flex min-h-[42px] items-center rounded-full border border-[#F5951C] px-4 py-2 text-xs font-semibold text-[#231F1D] transition hover:bg-[#F5951C]/15 dark:text-[#FAF7F1]"
                  >
                    Explore Destinations
                  </Link>
                  <Link
                    href="/journey-passport"
                    className="inline-flex min-h-[42px] items-center rounded-full bg-[#F36523] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#DF5616]"
                  >
                    Plan This Getaway &rarr;
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  disabled
                  className="min-h-[42px] cursor-not-allowed rounded-full bg-[#EADFD2] px-4 py-2 text-xs font-semibold text-[#5E524A]"
                >
                  Plan This Getaway (wired in Phase 2)
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
