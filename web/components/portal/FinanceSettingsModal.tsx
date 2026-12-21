"use client";

import React, { useEffect, useState } from "react";
import { validateTanNumber } from "@/lib/portal/r172-financial-controls";

interface FinanceSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function FinanceSettingsModal({ isOpen, onClose }: FinanceSettingsModalProps) {
  const [tanNumber, setTanNumber] = useState("");
  const [tcsEnabled, setTcsEnabled] = useState(false);
  const [minMarginPct, setMinMarginPct] = useState("12");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setFeedback(null);
    setError(null);
    fetch("/api/portal/crm/finance-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.settings) {
          setTanNumber(d.settings.tan_number || "");
          setTcsEnabled(Boolean(d.settings.tcs_enabled));
          setMinMarginPct(String(d.settings.min_margin_alert_pct ?? 12));
        }
      })
      .finally(() => setLoading(false));
  }, [isOpen]);

  if (!isOpen) return null;

  const tanValid = validateTanNumber(tanNumber);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/portal/crm/finance-settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tanNumber: tanNumber.trim().toUpperCase() || null,
          tcsEnabled,
          minMarginAlertPct: Number(minMarginPct || 12),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || "Failed to save settings.");
      } else {
        setFeedback("Finance & TCS settings updated.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Finance & TAN/TCS Settings"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[#EADFD2] bg-[#FAF7F1] p-5 text-[#231F1D] shadow-2xl dark:border-white/15 dark:bg-[#161413] dark:text-[#FAF7F1]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-serif text-lg font-bold">Finance &amp; TAN-Gated TCS Settings</h2>
            <p className="text-xs text-[#5E524A] dark:text-zinc-400">
              MH-02 Margin Threshold &amp; MH-03 2% Overseas TCS Master Gate
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full border border-[#EADFD2] text-xs font-bold dark:border-white/15"
          >
            ✕
          </button>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs">Loading finance settings...</p>
        ) : (
          <form onSubmit={handleSave} className="mt-4 space-y-4 text-xs">
            {feedback && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 font-semibold text-emerald-700 dark:text-emerald-300">
                {feedback}
              </div>
            )}
            {error && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 font-semibold text-rose-700 dark:text-rose-300">
                {error}
              </div>
            )}

            <label className="block space-y-1">
              <span className="font-bold">SMV TAN Number (10-char)</span>
              <input
                type="text"
                maxLength={10}
                value={tanNumber}
                onChange={(e) => setTanNumber(e.target.value.toUpperCase())}
                placeholder="e.g., CHEA12345B"
                className="w-full rounded-lg border border-[#EADFD2] bg-white px-3 py-2 uppercase dark:border-white/15 dark:bg-[#1E1B1A]"
              />
            </label>

            <label className="flex items-start gap-2.5 rounded-xl border border-[#F5951C]/40 bg-[#FFF8EE] p-3 dark:bg-[#F5951C]/10">
              <input
                type="checkbox"
                checked={tcsEnabled}
                disabled={!tanValid && !tcsEnabled}
                onChange={(e) => setTcsEnabled(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#F36523]"
              />
              <span>
                <strong className="block">Enable 2% Overseas TCS Collection (MH-03)</strong>
                <span className="text-[11px] text-[#5E524A] dark:text-zinc-400">
                  Strictly keep OFF until SMV’s official TAN certificate is issued. Cannot be enabled without a valid TAN.
                </span>
              </span>
            </label>

            <label className="block space-y-1">
              <span className="font-bold">Low-Margin Alert Threshold (%) — MH-02</span>
              <input
                type="number"
                step="0.5"
                min={0}
                max={100}
                value={minMarginPct}
                onChange={(e) => setMinMarginPct(e.target.value)}
                className="w-full rounded-lg border border-[#EADFD2] bg-white px-3 py-2 dark:border-white/15 dark:bg-[#1E1B1A]"
              />
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <a
                href="/api/portal/crm/finance-settings?export=tcs_csv"
                className="rounded-lg border border-[#F36523]/50 px-3 py-2 font-bold text-[#F36523] hover:bg-[#F36523]/10"
              >
                Export Quarterly TCS CSV
              </a>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-[#F36523] px-4 py-2 font-bold text-white hover:bg-[#DF5616] disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
