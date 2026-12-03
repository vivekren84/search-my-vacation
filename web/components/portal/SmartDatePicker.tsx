"use client";

import { useEffect, useMemo, useRef, useState } from "react";

interface SmartDatePickerProps {
  value: string;
  onChange: (nextIso: string) => void;
  minDate?: string;
  syncMonthFrom?: string;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];

function parseYearMonth(iso?: string): { year: number; month: number } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m] = iso.split("-").map(Number);
  return { year: y, month: m - 1 };
}

function formatDisplayDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  const [y, m, d] = iso.split("-").map(Number);
  return `${String(d).padStart(2, "0")} ${MONTH_NAMES[m - 1].slice(0, 3)} ${y}`;
}

export function SmartDatePicker({
  value,
  onChange,
  minDate,
  syncMonthFrom,
  disabled = false,
  placeholder = "Select date",
  ariaLabel = "Select date",
  className = "",
}: SmartDatePickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  const initialYm = useMemo(() => {
    return (
      parseYearMonth(value) ||
      parseYearMonth(syncMonthFrom) ||
      parseYearMonth(minDate) || {
        year: new Date().getFullYear(),
        month: new Date().getMonth(),
      }
    );
  }, [value, syncMonthFrom, minDate]);

  const [viewYear, setViewYear] = useState(initialYm.year);
  const [viewMonth, setViewMonth] = useState(initialYm.month);

  // Sync active visible calendar month whenever syncMonthFrom (e.g. startDate) changes
  useEffect(() => {
    const synced = parseYearMonth(syncMonthFrom);
    if (synced) {
      setViewYear(synced.year);
      setViewMonth(synced.month);
    }
  }, [syncMonthFrom]);

  // When opening, focus on current value month, or syncMonthFrom if value is empty
  function handleToggleOpen() {
    if (disabled) return;
    if (!isOpen) {
      const target =
        parseYearMonth(value) ||
        parseYearMonth(syncMonthFrom) ||
        parseYearMonth(minDate);
      if (target) {
        setViewYear(target.year);
        setViewMonth(target.month);
      }
    }
    setIsOpen((prev) => !prev);
  }

  useEffect(() => {
    if (!isOpen) return;
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setIsOpen(false);
      }
    }
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") setIsOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [isOpen]);

  const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(viewYear, viewMonth, 1)).getUTCDay();

  function prevMonth() {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  const cells: Array<{ day: number; iso: string } | null> = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(
      d
    ).padStart(2, "0")}`;
    cells.push({ day: d, iso });
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        data-date-value={value}
        onClick={handleToggleOpen}
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-[#CBD5E1] dark:border-white/15 bg-[#F8FAFC] dark:bg-[#09090B] px-3 py-2 text-left text-sm text-[#0F172A] dark:text-white transition hover:border-[#F5951C]/70 focus:border-[#F5951C] focus:outline-none disabled:bg-slate-200 dark:disabled:bg-white/5 disabled:text-slate-500 dark:disabled:text-white/40 disabled:opacity-70 disabled:cursor-not-allowed"
      >
        <span className={value ? "font-medium" : "text-[#94A3B8] dark:text-white/40"}>
          {value ? formatDisplayDate(value) : placeholder}
        </span>
        <span className="text-xs text-[#64748B] dark:text-white/50" aria-hidden="true">
          📅
        </span>
      </button>

      {isOpen && !disabled && (
        <div
          role="region"
          aria-label={`${ariaLabel} calendar`}
          className="absolute left-0 z-50 mt-1.5 w-72 rounded-2xl border border-[#CBD5E1] dark:border-white/15 bg-white dark:bg-[#111827] p-3.5 shadow-2xl text-[#0F172A] dark:text-white"
        >
          {/* Month Header */}
          <div className="flex items-center justify-between mb-2.5">
            <button
              type="button"
              onClick={prevMonth}
              aria-label="Previous month"
              className="rounded-lg px-2 py-1 text-xs font-bold text-[#475569] dark:text-white/75 hover:bg-[#F1F5F9] dark:hover:bg-white/10"
            >
              ‹
            </button>
            <span className="text-xs font-bold tracking-wide">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={nextMonth}
              aria-label="Next month"
              className="rounded-lg px-2 py-1 text-xs font-bold text-[#475569] dark:text-white/75 hover:bg-[#F1F5F9] dark:hover:bg-white/10"
            >
              ›
            </button>
          </div>

          {/* Weekday Row */}
          <div className="grid grid-cols-7 gap-1 mb-1 text-center text-[10px] font-semibold text-[#64748B] dark:text-white/50">
            {WEEKDAYS.map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>

          {/* Day Grid */}
          <div className="grid grid-cols-7 gap-1">
            {cells.map((cell, idx) => {
              if (!cell) return <span key={`empty-${idx}`} />;
              const isBeforeMin = Boolean(minDate && cell.iso < minDate);
              const isSelected = value === cell.iso;
              return (
                <button
                  key={cell.iso}
                  type="button"
                  disabled={isBeforeMin}
                  onClick={() => {
                    onChange(cell.iso);
                    setIsOpen(false);
                  }}
                  className={`h-8 rounded-lg text-xs font-medium transition ${
                    isSelected
                      ? "bg-[#F5951C] font-bold text-[#0F172A] shadow-sm"
                      : isBeforeMin
                      ? "text-[#CBD5E1] dark:text-white/20 cursor-not-allowed line-through"
                      : "text-[#0F172A] dark:text-white/90 hover:bg-[#F5951C]/20"
                  }`}
                >
                  {cell.day}
                </button>
              );
            })}
          </div>

          {value && (
            <div className="mt-2.5 pt-2 border-t border-[#E2E8F0] dark:border-white/10 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onChange("");
                  setIsOpen(false);
                }}
                className="text-[11px] font-semibold text-[#64748B] dark:text-white/60 hover:text-[#F5951C]"
              >
                Clear date
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
