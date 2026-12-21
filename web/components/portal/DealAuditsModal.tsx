"use client";

import React, { useEffect, useState } from "react";
import { isRaahiCrmEnabled } from "@/config/raahi.config";
import type { DealAuditScorecard } from "@/lib/raahi/milestone4-types";

interface StaffDealAuditItem {
  id: string;
  destination_name: string;
  quoted_price_text: string;
  quote_url: string;
  quote_summary: string;
  travel_month: string;
  nights: number;
  status: "pending" | "in_review" | "completed";
  scorecard: DealAuditScorecard | null;
  created_at: string;
  sla_hours_remaining?: number;
  customer_preferences?: {
    preferred_stay_category?: string;
    adults_count?: number;
    children_count?: number;
    seniors_count?: number;
    comfort_tier?: string;
    pace_preference?: string;
  } | null;
  customer_accounts?: {
    full_name?: string;
    email?: string;
    mobile_e164?: string;
  } | null;
}

interface DealAuditsModalProps {
  isOpen: boolean;
  reviewerName: string;
  onClose: () => void;
  onPendingCountChange?: (count: number) => void;
  onConvertToJourney?: (item: StaffDealAuditItem) => void;
}

export function DealAuditsModal({
  isOpen,
  reviewerName,
  onClose,
  onPendingCountChange,
  onConvertToJourney,
}: DealAuditsModalProps) {
  const [audits, setAudits] = useState<StaffDealAuditItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<DealAuditScorecard["verdict"]>("Check Gaps Before Paying");
  const [dealScore, setDealScore] = useState<number>(64);
  const [smvBenchmarkLabel, setSmvBenchmarkLabel] = useState("");
  const [missingTransfers, setMissingTransfers] = useState("");
  const [hiddenTaxesRisk, setHiddenTaxesRisk] = useState("");
  const [roomTierRisk, setRoomTierRisk] = useState("");
  const [pacingRisk, setPacingRisk] = useState("");
  const [designerSummary, setDesignerSummary] = useState("");
  const [saving, setSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  async function loadAudits() {
    const res = await fetch("/api/portal/crm/deal-audits", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      const list: StaffDealAuditItem[] = Array.isArray(data.audits) ? data.audits : [];
      setAudits(list);
      onPendingCountChange?.(list.filter((a) => a.status !== "completed").length);
    }
  }

  useEffect(() => {
    loadAudits();
  }, [isOpen]);

  function openEditor(item: StaffDealAuditItem) {
    setActiveId(item.id);
    setValidationError(null);
    if (item.scorecard) {
      setVerdict(item.scorecard.verdict);
      setDealScore(
        typeof item.scorecard.dealScore === "number"
          ? item.scorecard.dealScore
          : item.scorecard.verdict === "Looks Solid"
            ? 85
            : item.scorecard.verdict === "Check Gaps Before Paying"
              ? 64
              : 42
      );
      setSmvBenchmarkLabel(item.scorecard.smvBenchmarkLabel || "");
      setMissingTransfers(item.scorecard.missingTransfers);
      setHiddenTaxesRisk(item.scorecard.hiddenTaxesRisk);
      setRoomTierRisk(item.scorecard.roomTierRisk);
      setPacingRisk(item.scorecard.pacingRisk);
      setDesignerSummary(item.scorecard.designerSummary);
    } else {
      setVerdict("Check Gaps Before Paying");
      setDealScore(64);
      setSmvBenchmarkLabel("");
      setMissingTransfers("");
      setHiddenTaxesRisk("");
      setRoomTierRisk("");
      setPacingRisk("");
      setDesignerSummary("");
    }
  }

  async function handlePublish(e: React.FormEvent) {
    e.preventDefault();
    if (!activeId) return;
    if (!designerSummary.trim()) {
      setValidationError("Please enter your Journey Designer Summary before publishing.");
      return;
    }
    setValidationError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/portal/crm/deal-audits", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: activeId,
          status: "completed",
          scorecard: {
            verdict,
            dealScore,
            smvBenchmarkLabel,
            missingTransfers,
            hiddenTaxesRisk,
            roomTierRisk,
            pacingRisk,
            designerSummary,
            reviewedBy: reviewerName || "SMV Journey Designer",
            reviewedAt: new Date().toISOString(),
          },
        }),
      });
      if (res.ok) {
        setActiveId(null);
        await loadAudits();
      }
    } finally {
      setSaving(false);
    }
  }

  if (!isOpen || !isRaahiCrmEnabled()) return null;

  return (
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] p-6 text-[#0F172A] dark:text-white shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] dark:border-white/10 pb-3">
          <div>
            <h2 className="text-lg font-bold">Compare Deals (Raahi RAAHI-04)</h2>
            <p className="text-xs text-[#475569] dark:text-zinc-400">
              Review customer-submitted OTA quotes and publish structured Journey Designer Scorecards.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-3 py-1 text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/10"
          >
            ✕
          </button>
        </div>

        {audits.length === 0 ? (
          <p className="py-8 text-center text-sm text-[#475569] dark:text-zinc-400">
            No Compare Deals requests submitted yet.
          </p>
        ) : (
          <div className="space-y-4">
            {audits.map((a) => (
              <div
                key={a.id}
                className="rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8FAFC] dark:bg-[#09090B] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold">
                      {a.destination_name} {a.quoted_price_text ? `• ${a.quoted_price_text}` : ""}
                    </p>
                    <p className="text-xs text-[#475569] dark:text-zinc-400">
                      Client: {a.customer_accounts?.full_name || "Traveller"} ({a.customer_accounts?.email || ""}) •{" "}
                      {a.travel_month} • {a.nights}N
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {a.status !== "completed" && typeof a.sla_hours_remaining === "number" && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          a.sla_hours_remaining <= 0
                            ? "bg-rose-500/15 text-rose-600 dark:text-rose-300"
                            : a.sla_hours_remaining <= 6
                              ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                              : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                        }`}
                      >
                        {a.sla_hours_remaining <= 0
                          ? `SLA Overdue (${Math.abs(a.sla_hours_remaining).toFixed(0)}h)`
                          : `24h SLA: ${a.sla_hours_remaining.toFixed(0)}h left`}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                        a.status === "completed"
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                          : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {a.status}
                    </span>
                    {onConvertToJourney && (
                      <button
                        type="button"
                        onClick={() => onConvertToJourney(a)}
                        className="rounded-lg border border-[#F36523] px-2.5 py-1.5 text-xs font-bold text-[#F36523] hover:bg-[#F36523]/10"
                      >
                        Convert to Journey
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openEditor(a)}
                      className="rounded-lg bg-[#F5951C] px-3 py-1.5 text-xs font-bold text-[#0E0D0C]"
                    >
                      {a.status === "completed" ? "Edit Scorecard" : "Compare & Publish"}
                    </button>
                  </div>
                </div>

                {activeId !== a.id && a.quote_url && (
                  <p className="text-xs">
                    <strong>Quote URL:</strong>{" "}
                    <a
                      href={a.quote_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#F5951C] underline break-all"
                    >
                      {a.quote_url}
                    </a>
                  </p>
                )}
                {activeId !== a.id && a.quote_summary && (
                  <p className="text-xs text-[#475569] dark:text-zinc-300">
                    <strong>Summary:</strong> {a.quote_summary}
                  </p>
                )}

                {activeId === a.id && (
                  <form onSubmit={handlePublish} className="mt-3 pt-3 border-t border-[#E2E8F0] dark:border-white/10 space-y-3">
                    {/* R161-05: Read-only Client-Submitted Quote Reference separated from editable summary */}
                    <div className="rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-white dark:bg-[#121215] p-3 text-xs space-y-1">
                      <p className="font-bold uppercase tracking-wider text-[10px] text-[#475569] dark:text-zinc-400">
                        Client-Submitted Quote Reference (Read-Only)
                      </p>
                      <p>
                        <strong>Destination &amp; Window:</strong> {a.destination_name} • {a.travel_month} • {a.nights}N
                        {a.quoted_price_text ? ` • ${a.quoted_price_text}` : ""}
                      </p>
                      {a.customer_preferences && (
                        <p className="text-[#0F172A] dark:text-zinc-200">
                          <strong>ACCT-01 Preferences:</strong>{" "}
                          {a.customer_preferences.preferred_stay_category || "4-Star Premier"} •{" "}
                          {a.customer_preferences.adults_count ?? 2}A
                          {a.customer_preferences.children_count ? ` + ${a.customer_preferences.children_count}C` : ""}
                          {a.customer_preferences.seniors_count ? ` + ${a.customer_preferences.seniors_count}S` : ""} •{" "}
                          {a.customer_preferences.pace_preference || "Balanced"} Pace
                        </p>
                      )}
                      {a.quote_url ? (
                        <p>
                          <strong>Quote URL:</strong>{" "}
                          <a
                            href={a.quote_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#F5951C] underline break-all"
                          >
                            {a.quote_url}
                          </a>
                        </p>
                      ) : null}
                      {a.quote_summary ? (
                        <p className="text-[#475569] dark:text-zinc-300">
                          <strong>Client Notes:</strong> {a.quote_summary}
                        </p>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold mb-1">Verdict</label>
                        <select
                          value={verdict}
                          onChange={(e) => {
                            const nextVerdict = e.target.value as DealAuditScorecard["verdict"];
                            setVerdict(nextVerdict);
                            setDealScore(
                              nextVerdict === "Looks Solid"
                                ? 85
                                : nextVerdict === "Check Gaps Before Paying"
                                  ? 64
                                  : 42
                            );
                          }}
                          className="w-full rounded-lg border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] px-3 py-2 text-xs"
                        >
                          <option value="Looks Solid">Looks Solid</option>
                          <option value="Check Gaps Before Paying">Check Gaps Before Paying</option>
                          <option value="High Hidden-Cost / Pacing Risk">High Hidden-Cost / Pacing Risk</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">Indicative Deal Score (0–100)</label>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          required
                          value={dealScore}
                          onChange={(e) => setDealScore(Math.max(0, Math.min(100, Number(e.target.value))))}
                          className="w-full rounded-lg border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">SMV Land Benchmark (Optional)</label>
                        <input
                          type="text"
                          value={smvBenchmarkLabel}
                          onChange={(e) => setSmvBenchmarkLabel(e.target.value)}
                          placeholder="e.g. ₹62,000 – ₹74,000 (All-In Land)"
                          className="w-full rounded-lg border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold mb-1">Missing Transfers Check</label>
                        <input
                          type="text"
                          required
                          value={missingTransfers}
                          onChange={(e) => setMissingTransfers(e.target.value)}
                          placeholder="Check if private airport/inter-city transfers are included."
                          className="w-full rounded-lg border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">Hidden Taxes / Fees Risk</label>
                        <input
                          type="text"
                          required
                          value={hiddenTaxesRisk}
                          onChange={(e) => setHiddenTaxesRisk(e.target.value)}
                          placeholder="Verify GST, 5% TCS (if international), and local resort/green taxes."
                          className="w-full rounded-lg border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">Room Tier Check</label>
                        <input
                          type="text"
                          required
                          value={roomTierRisk}
                          onChange={(e) => setRoomTierRisk(e.target.value)}
                          placeholder="Confirm exact room category and meal plan (CP vs MAP)."
                          className="w-full rounded-lg border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold mb-1">Pacing Risk</label>
                        <input
                          type="text"
                          required
                          value={pacingRisk}
                          onChange={(e) => setPacingRisk(e.target.value)}
                          placeholder="Verify transfer drive hours vs. stay nights."
                          className="w-full rounded-lg border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] px-3 py-2 text-xs"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold mb-1">Journey Designer Summary *</label>
                      <textarea
                        rows={2}
                        required
                        value={designerSummary}
                        onChange={(e) => setDesignerSummary(e.target.value)}
                        placeholder="Write your clear, honest recommendation for the traveller (zero vendor margins)..."
                        className="w-full rounded-lg border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#121215] px-3 py-2 text-xs"
                      />
                    </div>
                    {validationError && (
                      <p className="text-xs font-semibold text-rose-500">{validationError}</p>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-lg bg-[#F5951C] px-4 py-2 text-xs font-bold text-[#0E0D0C]"
                      >
                        {saving ? "Publishing..." : "Publish Scorecard"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveId(null)}
                        className="rounded-lg border border-[#E2E8F0] dark:border-white/15 px-4 py-2 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
