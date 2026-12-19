"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import SiteBrand from "@/components/brand/SiteBrand";
import { siteContact } from "@/config/contact.config";
import {
  buildMonthGrid2027,
  CENTRAL_GAZETTED_2027,
  formatMonthDayUtc,
  getHolidaysForState2027,
  LONG_WEEKENDS_2027,
  MONTHLY_TRAVEL_IDEAS_2027,
  STATE_GAZETTED_2027,
  STATE_METADATA,
  type HolidayCategory,
  type HolidayEntry2027,
} from "@/lib/calendar/holidayCalendar2027";

type PaperSize = "A4" | "A3";

const WEEKDAY_HEADERS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

const STATE_HIGHLIGHT_GROUPS = STATE_METADATA.filter((s) => s.code !== "ALL").map((st) => {
  const entries = STATE_GAZETTED_2027.filter(
    (h) =>
      h.states.includes(st.code) &&
      !CENTRAL_GAZETTED_2027.some((cg) => cg.date === h.date && cg.name === h.name)
  ).slice(0, 3);
  return {
    code: st.code,
    label: st.label,
    entries,
  };
});

export default function HolidayCalendarPrintClient({
  backHref = "/calendar-preview-2027",
}: {
  backHref?: string;
}) {
  const [paperSize, setPaperSize] = useState<PaperSize>("A4");

  const holidays = useMemo(
    () => getHolidaysForState2027("ALL", { includeRestricted: true }),
    []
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

  const longWeekendDates = useMemo(() => {
    const set = new Set<string>();
    for (const lw of LONG_WEEKENDS_2027) {
      const startDay = Number(lw.startDate.slice(8, 10));
      const endDay = Number(lw.endDate.slice(8, 10));
      const prefix = lw.startDate.slice(0, 8);
      for (let d = startDay; d <= endDay; d++) {
        set.add(`${prefix}${d < 10 ? `0${d}` : d}`);
      }
    }
    return set;
  }, []);

  const monthGrids = useMemo(() => {
    return MONTHLY_TRAVEL_IDEAS_2027.map((idea) => ({
      idea,
      cells: buildMonthGrid2027(idea.month),
    }));
  }, []);

  const getDayPriorityCategory = (dayHolidays: HolidayEntry2027[]): HolidayCategory | null => {
    if (dayHolidays.some((h) => h.category === "central_gazetted")) return "central_gazetted";
    if (dayHolidays.some((h) => h.category === "state_gazetted")) return "state_gazetted";
    if (dayHolidays.some((h) => h.category === "central_restricted")) return "central_restricted";
    return null;
  };

  return (
    <div className="min-h-screen bg-[#EFE7DB] py-6 px-3 text-[#231F1D] print:bg-white print:p-0">
      <style jsx global>{`
        @page {
          size: ${paperSize === "A3" ? "A3 portrait" : "A4 portrait"};
          margin: 6mm;
        }
        @media print {
          html,
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .smv-print-hide,
          [aria-label*="ambient" i],
          [aria-label*="music" i],
          button[title*="music" i] {
            display: none !important;
          }
          .smv-poster-sheet {
            box-shadow: none !important;
            border: none !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            border-radius: 0 !important;
          }
        }
      `}</style>

      {/* Screen-Only Print Controls */}
      <div className="smv-print-hide mx-auto mb-5 flex max-w-[1060px] flex-col gap-3 rounded-2xl border border-[#EADFD2] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={backHref}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-[#EADFD2] bg-[#FAF7F1] px-4 py-1.5 text-xs font-semibold text-[#231F1D] hover:border-[#F36523]"
          >
            &larr; Back to Interactive Calendar
          </Link>
          <div
            role="group"
            aria-label="Paper size"
            className="inline-flex rounded-full border border-[#EADFD2] bg-[#FAF7F1] p-1"
          >
            {(["A4", "A3"] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setPaperSize(sz)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  paperSize === sz ? "bg-[#F36523] text-white" : "text-[#4A413B]"
                }`}
              >
                {sz} Poster
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <p className="text-[11px] text-[#5E524A]">
            For WhatsApp/social PNG: use Print &rarr; Save as PDF, or DevTools &ldquo;Capture node screenshot&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-[#F36523] px-5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-[#DF5616]"
          >
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6v-8z"
              />
            </svg>
            Print / Save Vector PDF ({paperSize})
          </button>
          <Link
            href={backHref}
            aria-label="Close print view"
            title="Close print view"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#EADFD2] bg-[#FAF7F1] text-sm font-bold text-[#231F1D] transition hover:border-[#F36523] hover:bg-[#F36523] hover:text-white"
          >
            ✕
          </Link>
        </div>
      </div>

      {/* Printable Poster Container */}
      <div
        className={`smv-poster-sheet mx-auto overflow-hidden rounded-2xl border border-[#EADFD2] bg-[#FAF7F1] shadow-xl ${
          paperSize === "A3" ? "max-w-[1160px]" : "max-w-[1000px]"
        }`}
      >
        {/* Top Dark Charcoal Header Band with Exact Official SMV Logo */}
        <header className="flex flex-wrap items-center justify-between gap-3 bg-[#231F1D] px-6 py-3 text-[#FAF7F1]">
          <div className="w-[215px]">
            <SiteBrand variant="header" surface="dark" linked={false} preload={true} />
          </div>
          <p className="font-serif text-sm italic text-[#F5951C]">
            More than a trip, It’s an Experience.
          </p>
        </header>

        {/* Golden Horizon Poster Hero */}
        <section className="border-b border-[#EADFD2] bg-gradient-to-b from-[#FFF4E6] via-[#FAF7F1] to-[#FAF7F1] px-6 pt-3 pb-2.5 text-center">
          <p className="font-serif text-3xl font-extrabold leading-none tracking-[0.1em] text-[#D88218]">
            2027
          </p>
          <div className="mt-1.5 inline-block rounded-full bg-gradient-to-r from-[#F36523] via-[#F58220] to-[#F36523] px-6 py-1 shadow-xs">
            <h1 className="font-serif text-sm font-bold uppercase tracking-[0.14em] text-white sm:text-base">
              India Holiday &amp; Travel Calendar
            </h1>
          </div>

          <div className="mx-auto mt-2 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 rounded-lg bg-[#231F1D] px-4 py-1.5 text-[11px] font-medium text-[#FAF7F1]">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#F36523]" />
              All India Holidays
            </span>
            <span className="text-[#6D6159]">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              State-wise Holidays
            </span>
            <span className="text-[#6D6159]">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="text-[#F5951C]">★</span>
              Long Weekends
            </span>
            <span className="text-[#6D6159]">|</span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-[#FDE7D6]" />
              Travel Ideas
            </span>
          </div>
        </section>

        {/* 4x3 Month Grid */}
        <section className="grid grid-cols-2 gap-2.5 px-5 pt-3 pb-2.5 sm:grid-cols-3 lg:grid-cols-4 print:grid-cols-4">
          {monthGrids.map(({ idea, cells }) => (
            <article
              key={idea.month}
              className="flex flex-col overflow-hidden rounded-xl border border-[#EADFD2] bg-white"
            >
              <div className="relative h-12 w-full overflow-hidden bg-[#231F1D]">
                <img
                  src={idea.bannerImage}
                  alt={idea.monthName}
                  className="h-full w-full object-cover opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#231F1D]/85 via-[#231F1D]/20 to-transparent" />
                <h2 className="absolute bottom-1 left-2.5 font-serif text-sm font-bold text-white">
                  {idea.monthName}
                </h2>
              </div>

              <div className="p-2">
                <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
                  {WEEKDAY_HEADERS.map((wd, idx) => (
                    <div
                      key={wd}
                      className={`text-[9px] font-bold ${
                        idx === 0 ? "text-[#F36523]" : "text-[#4A413B]"
                      }`}
                    >
                      {wd}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-0.5">
                  {cells.map((cell, idx) => {
                    if (!cell.date || cell.dayOfMonth === null) {
                      return <div key={`p-empty-${idea.month}-${idx}`} className="h-[19px]" />;
                    }

                    const dayHols = holidaysByDate.get(cell.date) ?? [];
                    const primaryCat = getDayPriorityCategory(dayHols);
                    const isLongWeekend = longWeekendDates.has(cell.date);

                    let cls =
                      "relative flex h-[19px] items-center justify-center rounded text-[10px] font-semibold ";
                    if (primaryCat === "central_gazetted") {
                      cls += "bg-[#F36523] text-white ";
                    } else if (primaryCat === "central_restricted") {
                      cls += "bg-[#FDE7D6] text-[#8E370D] ";
                    } else if (isLongWeekend) {
                      cls += "border border-[#F5951C] bg-[#FFF9F0] text-[#231F1D] ";
                    } else if (cell.isWeekend) {
                      cls += "text-[#6E6259] ";
                    } else {
                      cls += "text-[#231F1D] ";
                    }

                    return (
                      <div key={cell.date} className={cls}>
                        <span>{cell.dayOfMonth}</span>
                        {isLongWeekend && (
                          <span
                            aria-hidden="true"
                            className={`absolute top-0 right-0.5 text-[6px] leading-none ${
                              primaryCat === "central_gazetted" ? "text-[#FFF4E0]" : "text-[#F5951C]"
                            }`}
                          >
                            ★
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="mt-auto border-t border-[#F1E7DB] bg-[#FFF8F0] px-2 py-1.5">
                <p className="text-[9.5px] leading-tight text-[#3B322C]">
                  <strong className="text-[#F36523]">Travel Idea:</strong> {idea.headline} —{" "}
                  {idea.destinations}
                </p>
              </div>
            </article>
          ))}
        </section>

        {/* 3 Bottom Summary Cards */}
        <section className="grid grid-cols-1 gap-2.5 px-5 pb-2.5 md:grid-cols-3 print:grid-cols-3">
          {/* Card 1: All India Gazetted */}
          <div className="overflow-hidden rounded-xl border border-[#EADFD2] bg-white">
            <div className="bg-gradient-to-r from-[#F7B98A] to-[#F39C62] px-3 py-1.5 text-center">
              <h3 className="font-serif text-xs font-bold text-[#231F1D]">
                All India Holidays (Gazetted)
              </h3>
            </div>
            <ul className="grid grid-cols-1 gap-y-0.5 px-3 py-2 text-[9.5px] leading-snug">
              {CENTRAL_GAZETTED_2027.map((h) => (
                <li key={h.id} className="flex gap-2">
                  <span className="w-11 shrink-0 font-bold text-[#231F1D]">
                    {formatMonthDayUtc(h.date)}
                  </span>
                  <span className="text-[#4A413B]">
                    {h.name}
                    {h.isLunarTentative ? "*" : ""}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          {/* Card 2: State-wise Highlights */}
          <div className="overflow-hidden rounded-xl border border-[#EADFD2] bg-white">
            <div className="bg-gradient-to-r from-[#F7B98A] to-[#F39C62] px-3 py-1.5 text-center">
              <h3 className="font-serif text-xs font-bold text-[#231F1D]">
                State-wise Holidays 2027 (Highlights)
              </h3>
            </div>
            <div className="space-y-1.5 px-3 py-2 text-[9.5px] leading-snug">
              {STATE_HIGHLIGHT_GROUPS.map((grp) => (
                <div key={grp.code}>
                  <span className="font-bold text-[#231F1D]">{grp.label}: </span>
                  <span className="text-[#4A413B]">
                    {grp.entries
                      .map((e) => `${e.name} (${formatMonthDayUtc(e.date)})`)
                      .join(", ")}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Card 3: Long Weekend Getaways */}
          <div className="overflow-hidden rounded-xl border border-[#EADFD2] bg-white">
            <div className="bg-gradient-to-r from-[#F7B98A] to-[#F39C62] px-3 py-1.5 text-center">
              <h3 className="font-serif text-xs font-bold text-[#231F1D]">
                Long Weekend Getaways
              </h3>
            </div>
            <ul className="space-y-1 px-3 py-2 text-[9.5px] leading-snug">
              {LONG_WEEKENDS_2027.map((lw) => (
                <li key={lw.id}>
                  <span className="font-bold text-[#231F1D]">
                    ★ {lw.spanLabel} ({lw.totalDays}d):
                  </span>{" "}
                  <span className="text-[#4A413B]">
                    {lw.occasion} ({lw.leaveSummary})
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Legend Strip */}
        <section className="mx-5 mb-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EADFD2] bg-white px-3 py-1.5 text-[10px] text-[#4A413B]">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="font-bold text-[#231F1D]">Legend:</span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs bg-[#F36523]" />
              All India Gazetted Holiday
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2.5 w-2.5 rounded-xs border border-[#F5951C]/50 bg-[#FDE7D6]" />
              Major Festival / Restricted
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="font-bold text-[#F5951C]">★</span>
              Long Weekend Window
            </span>
          </div>
          <span className="italic text-[#6E6259]">*Lunar dates subject to moon sighting</span>
        </section>

        {/* Dark Charcoal Footer Band */}
        <footer className="bg-[#231F1D] px-6 py-2.5 text-center text-[#FAF7F1]">
          <p className="font-serif text-xs italic text-[#F5951C]">
            More than a trip, It’s an Experience.
          </p>
          <p className="mt-0.5 text-[10.5px] text-[#E2D6CA]">
            www.searchmyvacation.com &nbsp;|&nbsp; {siteContact.email} &nbsp;|&nbsp;{" "}
            {siteContact.phoneDisplay}
          </p>
        </footer>
      </div>
    </div>
  );
}
