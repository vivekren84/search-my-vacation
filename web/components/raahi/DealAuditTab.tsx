"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import { TRAVEL_MONTH_OPTIONS } from "@/config/raahi.config";
import type { DealAuditRequestRecord } from "@/lib/raahi/milestone4-types";

export interface DealAuditTabProps {
  dealAuditsRemaining?: number;
  onSubmitted?: () => void;
}

export function DealAuditTab({ dealAuditsRemaining, onSubmitted }: DealAuditTabProps = {}) {
  const { customer } = useCustomerAuth();

  const [audits, setAudits] = useState<DealAuditRequestRecord[]>([]);
  const [fetchedQuota, setFetchedQuota] = useState<number | null>(null);
  const [destinationName, setDestinationName] = useState("");
  const [quotedPriceText, setQuotedPriceText] = useState("");
  const [quoteUrl, setQuoteUrl] = useState("");
  const [quoteSummary, setQuoteSummary] = useState("");
  const [travelMonth, setTravelMonth] = useState("December");
  const [nights, setNights] = useState(5);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const effectiveQuota =
    typeof dealAuditsRemaining === "number" ? dealAuditsRemaining : (fetchedQuota ?? 0);

  async function loadAudits() {
    if (!customer) return;
    const res = await fetch("/api/customer/deal-audits", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      setAudits(Array.isArray(data.audits) ? data.audits : []);
    }
    if (typeof dealAuditsRemaining !== "number") {
      const mRes = await fetch("/api/customer/membership", { cache: "no-store" });
      if (mRes.ok) {
        const mData = await mRes.json();
        setFetchedQuota(Number(mData?.summary?.dealAuditsRemaining ?? 0));
      }
    }
  }

  useEffect(() => {
    loadAudits();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customer, dealAuditsRemaining]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/customer/deal-audits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinationName,
          quotedPriceText,
          quoteUrl,
          quoteSummary,
          travelMonth,
          nights,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setDestinationName("");
        setQuotedPriceText("");
        setQuoteUrl("");
        setQuoteSummary("");
        setFeedback("Quote submitted for Compare Deals! Our Journey Design Desk will review it within 24 hours.");
        await loadAudits();
        onSubmitted?.();
      } else {
        setFeedback(data.message || "Unable to submit Compare Deals request.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!customer) {
    return (
      <div className="rounded-2xl border border-[#e4d2b5] bg-white p-8 text-center dark:border-white/10 dark:bg-[#161412]">
        <h2 className="font-[family-name:var(--font-editorial)] text-2xl font-bold">
          Compare Deals (Raahi Trip Pass / Travel Club)
        </h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-[#5B3712] dark:text-white/75">
          Sign in to submit an external OTA or agent quote for a human Journey Designer comparison within 24 hours.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white"
        >
          Sign In to Submit Quote
        </Link>
      </div>
    );
  }

  return (
    <div id="compare-deals" className="space-y-6">
      {effectiveQuota <= 0 ? (
        <div className="rounded-2xl border border-[#e4d2b5] bg-[#FFF8EE] p-6 dark:border-white/10 dark:bg-[#1E1914] space-y-3">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F36523]">
            Raahi Trip Pass &amp; Travel Club Benefit
          </p>
          <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
            Compare Deals with a Human Journey Designer
          </h2>
          <p className="text-sm text-[#5B3712] dark:text-white/75">
            Compare Deals is included with <strong>Raahi Trip Pass (₹999)</strong> and <strong>Raahi Travel Club (₹1,499/yr)</strong>. Upgrade above to submit MakeMyTrip, Agoda, or agent quotes for a 24-hour structural comparison.
          </p>
          <Link
            href="/my-journeys?tab=membership"
            className="inline-flex rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027]"
          >
            Get Raahi Trip Pass / Travel Club
          </Link>
        </div>
      ) : (
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] space-y-4"
      >
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#F36523]">
            Compare Deals · {effectiveQuota} Remaining
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-editorial)] text-xl font-bold">
            Submit an External Quote to Compare Deals
          </h2>
          <p className="mt-1 rounded-xl border border-[#F5951C]/30 bg-[#F5951C]/10 px-3.5 py-2 text-xs text-[#5B3712] dark:text-amber-200">
            <strong>Tip:</strong> Please paste the relevant package or hotel URL (from MakeMyTrip, Agoda, Booking.com, or your quote email) along with the quoted price so our Journey Designer can check for missing transfers, hidden taxes, room-tier downgrades, and pacing risks.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">Destination *</label>
            <input
              type="text"
              required
              value={destinationName}
              onChange={(e) => setDestinationName(e.target.value)}
              placeholder="e.g. Bali, Kashmir"
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Quoted Total Price</label>
            <input
              type="text"
              value={quotedPriceText}
              onChange={(e) => setQuotedPriceText(e.target.value)}
              placeholder="e.g. ₹68,000 for 2 adults"
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Travel Month</label>
            <select
              value={travelMonth}
              onChange={(e) => setTravelMonth(e.target.value)}
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-[#0E0D0C]"
            >
              {TRAVEL_MONTH_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Nights</label>
            <input
              type="number"
              min={1}
              max={21}
              value={nights}
              onChange={(e) => setNights(Number(e.target.value))}
              className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold">Relevant Quote / Package URL</label>
          <input
            type="url"
            value={quoteUrl}
            onChange={(e) => setQuoteUrl(e.target.value)}
            placeholder="https://www.makemytrip.com/... or https://www.agoda.com/..."
            className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold">Package Summary / Hotels &amp; Inclusions</label>
          <textarea
            rows={3}
            value={quoteSummary}
            onChange={(e) => setQuoteSummary(e.target.value)}
            placeholder="Paste hotel names, room type, meal plan, and transfer details..."
            className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
          />
        </div>

        {feedback && <p className="text-xs font-semibold text-[#F36523]">{feedback}</p>}

        <button
          type="submit"
          disabled={submitting}
          className="rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027] disabled:opacity-50"
        >
          {submitting ? "Submitting..." : "Submit for 24h Compare Deals"}
        </button>
      </form>
      )}

      {/* Submitted Compare Deals & Scorecards */}
      <div className="space-y-4">
        <h3 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
          Your Compare Deals Scorecards ({audits.length})
        </h3>
        {audits.length === 0 ? (
          <p className="text-sm text-[#2A211C]/70 dark:text-white/70">
            No Compare Deals submissions yet.
          </p>
        ) : (
          audits.map((a) => {
            const raw = a as unknown as Record<string, unknown>;
            const dest = String(raw.destination_name || a.destinationName || "");
            const price = String(raw.quoted_price_text || a.quotedPriceText || "");
            const sc = a.scorecard;

            return (
              <div
                key={a.id}
                className="rounded-2xl border border-[#e4d2b5] bg-white p-5 dark:border-white/10 dark:bg-[#161412] space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="font-[family-name:var(--font-editorial)] text-lg font-bold">
                      {dest} {price ? `• ${price}` : ""}
                    </h4>
                    <p className="text-xs text-[#2A211C]/70 dark:text-white/65">
                      {String(raw.travel_month || a.travelMonth || "")} • {a.nights} Nights
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                      a.status === "completed"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    {a.status === "completed" ? "Scorecard Ready" : "Pending Journey Designer"}
                  </span>
                </div>

                {sc && (() => {
                  const score =
                    typeof sc.dealScore === "number"
                      ? sc.dealScore
                      : sc.verdict === "Looks Solid"
                        ? 85
                        : sc.verdict === "Check Gaps Before Paying"
                          ? 64
                          : 42;
                  const scoreTone =
                    score >= 80
                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                      : score >= 55
                        ? "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30"
                        : "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30";
                  return (
                  <div className="rounded-xl border border-[#e4d2b5]/70 bg-[#FFFDFC] p-4 dark:border-white/10 dark:bg-white/5 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-sm text-[#F36523]">Verdict: {sc.verdict}</p>
                      <span className={`rounded-full border px-3 py-1 text-xs font-bold ${scoreTone}`}>
                        Indicative Deal Score: {score} / 100
                      </span>
                    </div>
                    {sc.smvBenchmarkLabel && (
                      <p className="rounded-lg border border-[#e4d2b5]/60 bg-[#FFF8EE] px-3 py-1.5 text-xs dark:border-white/10 dark:bg-white/5">
                        <strong>SMV All-In Land Benchmark:</strong> {sc.smvBenchmarkLabel}
                      </p>
                    )}
                    <p><strong>Transfers Check:</strong> {sc.missingTransfers}</p>
                    <p><strong>Taxes / Hidden Fees Risk:</strong> {sc.hiddenTaxesRisk}</p>
                    <p><strong>Room Tier Check:</strong> {sc.roomTierRisk}</p>
                    <p><strong>Pacing Risk:</strong> {sc.pacingRisk}</p>
                    <p className="pt-1 border-t border-[#e4d2b5]/50 dark:border-white/10">
                      <strong>Journey Designer Summary ({sc.reviewedBy}):</strong> {sc.designerSummary}
                    </p>
                  </div>
                  );
                })()}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
