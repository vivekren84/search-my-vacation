"use client";

import React, { useEffect, useState } from "react";
import {
  calculateCancellationMath,
  computeOverseasTcs,
  computeTripPnL,
  DEFAULT_CANCELLATION_SLABS,
} from "@/lib/portal/r172-financial-controls";
import { siteBrand } from "@/config/brand.config";
import { siteContact } from "@/config/contact.config";

interface TripFinancialControlsPanelProps {
  mode: "pnl" | "cancellations";
  trip: Record<string, any>;
  bookings: Array<Record<string, any>>;
  payouts: Array<Record<string, any>>;
  payments: Array<Record<string, any>>;
  callerRole: string;
  onRefresh: () => Promise<void> | void;
  onOpenFinanceSettings?: () => void;
}

function fmtInr(val: number): string {
  return `₹${Math.round(val).toLocaleString("en-IN")}`;
}

export function TripFinancialControlsPanel({
  mode,
  trip,
  bookings,
  payouts,
  payments,
  callerRole,
  onRefresh,
  onOpenFinanceSettings,
}: TripFinancialControlsPanelProps) {
  const isFinanceAdmin = callerRole === "super_admin" || callerRole === "administrator";
  const [financeSettings, setFinanceSettings] = useState<{
    tcs_enabled: boolean;
    tan_number: string | null;
    min_margin_alert_pct: number;
  }>({ tcs_enabled: false, tan_number: null, min_margin_alert_pct: 12 });

  // Cancellation form state
  const grossVal = Number(trip.total_selling_price || trip.quote_price || 0);
  const [vendorRecoverable, setVendorRecoverable] = useState<string>(String(grossVal));
  const [vendorPenalty, setVendorPenalty] = useState<string>("0");
  const [smvFee, setSmvFee] = useState<string>("0");
  const [gstRatePct, setGstRatePct] = useState<string>("18");
  const [cancelNotes, setCancelNotes] = useState<string>("");
  const [markCancelled, setMarkCancelled] = useState<boolean>(false);
  const [savingCancel, setSavingCancel] = useState<boolean>(false);
  const [cancelHistory, setCancelHistory] = useState<Array<Record<string, any>>>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isFinanceAdmin) return;
    fetch("/api/portal/crm/finance-settings", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.settings) {
          setFinanceSettings({
            tcs_enabled: Boolean(d.settings.tcs_enabled),
            tan_number: d.settings.tan_number || null,
            min_margin_alert_pct: Number(d.settings.min_margin_alert_pct ?? 12),
          });
        }
      })
      .catch(() => {});
  }, [isFinanceAdmin]);

  useEffect(() => {
    if (mode !== "cancellations" || !trip?.id) return;
    fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/cancellations`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.cancellations) setCancelHistory(d.cancellations);
      })
      .catch(() => {});
  }, [mode, trip?.id]);

  if (mode === "pnl") {
    if (!isFinanceAdmin) {
      return (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-200">
          Trip P&amp;L &amp; Variance is restricted to Super Admin and Administrator roles.
        </div>
      );
    }

    const pnl = computeTripPnL({
      trip,
      bookings,
      payouts,
      payments,
      minMarginAlertPct: financeSettings.min_margin_alert_pct,
    });

    const tcs = computeOverseasTcs({
      tcsEnabled: financeSettings.tcs_enabled,
      tripType: trip.trip_type,
      grossPackageValue: pnl.liveRevenue,
      hasValidPayerPan: Boolean(trip.payer_pan_provided),
    });

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#231F1D] dark:text-white">
              Trip P&amp;L &amp; Variance (Read-Only)
            </h3>
            <p className="text-[11px] text-[#5E524A] dark:text-zinc-400">
              Real-time quoted vs. live revenue, vendor commitments, and non-ITC GST impact.
            </p>
          </div>
          {onOpenFinanceSettings && (
            <button
              type="button"
              onClick={onOpenFinanceSettings}
              className="rounded-lg border border-[#F5951C]/50 bg-[#FFF8EE] px-3 py-1.5 text-[11px] font-bold text-[#B84B14] hover:bg-[#FDE7D6] dark:bg-[#F5951C]/15 dark:text-[#F5951C]"
            >
              Finance &amp; TAN/TCS Settings
            </button>
          )}
        </div>

        {pnl.isBelowThreshold && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
            Margin Alert: Realized margin ({pnl.realizedMarginPct.toFixed(1)}%) is below the{" "}
            {pnl.minMarginAlertPct}% threshold.
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-[#EADFD2] bg-[#FAF7F1] p-3.5 dark:border-white/10 dark:bg-white/5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6259] dark:text-zinc-400">
              Revenue (Quoted vs Live)
            </p>
            <p className="mt-1 text-base font-bold text-[#231F1D] dark:text-white">
              {fmtInr(pnl.liveRevenue)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#5E524A] dark:text-zinc-400">
              Quoted: {fmtInr(pnl.quotedRevenue)} · Collected: {fmtInr(pnl.collectedRevenue)}
            </p>
          </div>

          <div className="rounded-xl border border-[#EADFD2] bg-[#FAF7F1] p-3.5 dark:border-white/10 dark:bg-white/5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6259] dark:text-zinc-400">
              Effective Live Cost
            </p>
            <p className="mt-1 text-base font-bold text-[#231F1D] dark:text-white">
              {fmtInr(pnl.effectiveLiveCost)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#5E524A] dark:text-zinc-400">
              Quoted: {fmtInr(pnl.quotedCost)} · Non-ITC GST: {fmtInr(pnl.nonItcGstCost)}
            </p>
          </div>

          <div
            className={`rounded-xl border p-3.5 ${
              pnl.isBelowThreshold
                ? "border-rose-500/40 bg-rose-500/10"
                : "border-emerald-500/35 bg-emerald-500/10"
            }`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#6E6259] dark:text-zinc-300">
              Realized Net Margin
            </p>
            <p className="mt-1 text-base font-bold text-[#231F1D] dark:text-white">
              {fmtInr(pnl.realizedMarginInr)} ({pnl.realizedMarginPct.toFixed(1)}%)
            </p>
            <p className="mt-0.5 text-[11px] text-[#5E524A] dark:text-zinc-300">
              Projected: {fmtInr(pnl.projectedMarginInr)} · Variance: {fmtInr(pnl.marginVarianceInr)}
            </p>
          </div>
        </div>

        {/* Statutory Tax & TCS Summary */}
        <div className="rounded-xl border border-[#EADFD2] bg-white p-4 dark:border-white/10 dark:bg-white/5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#231F1D] dark:text-white">
              Statutory Tax &amp; TAN-Gated Overseas TCS (MH-03)
            </p>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                financeSettings.tcs_enabled
                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
              }`}
            >
              {financeSettings.tcs_enabled
                ? `TCS ACTIVE (TAN: ${financeSettings.tan_number})`
                : "TCS OFF — Pending TAN Activation"}
            </span>
          </div>
          <p className="mt-1.5 text-[11px] text-[#5E524A] dark:text-zinc-400">
            5% Gross GST Package Billing · {tcs.reason} · Computed TCS:{" "}
            <strong className="text-[#231F1D] dark:text-white">
              {fmtInr(tcs.tcsAmount)} ({tcs.tcsRate}%)
            </strong>
          </p>
        </div>
      </div>
    );
  }

  // MH-04 Cancellation Calculator
  const math = calculateCancellationMath({
    grossBookingValue: grossVal,
    departureDate: trip.start_date || null,
    cancellationDate: new Date().toISOString().slice(0, 10),
    vendorRecoverable: Number(vendorRecoverable || 0),
    vendorPenalty: Number(vendorPenalty || 0),
    smvCancellationFee: Number(smvFee || 0),
    gstRatePct: Number(gstRatePct || 18),
  });

  async function handleSaveCancellation(e: React.FormEvent) {
    e.preventDefault();
    setSavingCancel(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/cancellations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departureDate: trip.start_date || null,
          grossBookingValue: grossVal,
          vendorRecoverable: Number(vendorRecoverable || 0),
          vendorPenalty: Number(vendorPenalty || 0),
          smvCancellationFee: Number(smvFee || 0),
          gstRatePct: Number(gstRatePct || 18),
          notes: cancelNotes,
          markTripCancelled: markCancelled,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setStatusMsg("Cancellation saved, event logged, and Finance Zoho Credit Note task created.");
        await onRefresh();
        const histRes = await fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/cancellations`, {
          cache: "no-store",
        });
        const histData = await histRes.json();
        if (histData?.cancellations) setCancelHistory(histData.cancellations);
      } else {
        setStatusMsg(data.message || "Failed to save cancellation.");
      }
    } finally {
      setSavingCancel(false);
    }
  }

  function handlePrintCancellationPdf() {
    const win = window.open("", "_blank", "width=850,height=900");
    if (!win) return;
    win.document.write(`<!doctype html>
<html><head><title>Cancellation Summary — ${trip.deal_reference_id || "SMV"}</title>
<style>
  body { font-family: Georgia, serif; color: #231F1D; margin: 32px; background: #fff; }
  .hdr { background: #231F1D; color: #FAF7F1; padding: 18px 24px; display: flex; justify-content: space-between; align-items: center; border-radius: 8px; }
  .hdr img { height: 36px; }
  .box { border: 1px solid #EADFD2; border-radius: 8px; padding: 18px; margin-top: 20px; background: #FAF7F1; }
  table { width: 100%; border-collapse: collapse; margin-top: 14px; font-family: sans-serif; font-size: 13px; }
  th, td { padding: 10px 12px; border-bottom: 1px solid #EADFD2; text-align: left; }
  th { background: #FDE7D6; }
  .total { font-weight: bold; font-size: 15px; background: #FFF8EE; }
  .ftr { margin-top: 28px; font-size: 11px; color: #5E524A; border-top: 1px solid #EADFD2; padding-top: 12px; }
</style></head><body>
<div class="hdr">
  <img src="${window.location.origin}${siteBrand.assets.headerDarkSurface}" alt="Search My Vacation" />
  <div style="font-size:12px;color:#F5951C;">More than a trip, It’s an Experience.</div>
</div>
<h2 style="margin-top:24px;color:#F36523;">Trip Cancellation &amp; Refund Summary</h2>
<p style="font-family:sans-serif;font-size:13px;">
  <strong>Reference:</strong> ${trip.deal_reference_id || "—"} &nbsp;|&nbsp;
  <strong>Destination:</strong> ${trip.destination || "—"} &nbsp;|&nbsp;
  <strong>Slab:</strong> ${math.matchedSlab.label}
</p>
<div class="box">
  <table>
    <tr><th>Component</th><th>Amount (INR)</th></tr>
    <tr><td>Gross Package Value</td><td>${fmtInr(math.grossBookingValue)}</td></tr>
    <tr><td>Vendor Recoverable Amount</td><td>${fmtInr(math.vendorRecoverable)}</td></tr>
    <tr><td>Supplier / Vendor Cancellation Penalty</td><td>${fmtInr(math.vendorPenalty)}</td></tr>
    <tr><td>SMV Retained Cancellation / Service Fee</td><td>${fmtInr(math.smvCancellationFee)}</td></tr>
    <tr><td>GST on Retained Service Fee (${gstRatePct}%)</td><td>${fmtInr(math.gstAmount)}</td></tr>
    <tr class="total"><td>Net Refundable to Client</td><td>${fmtInr(math.netRefundAmount)}</td></tr>
  </table>
  ${cancelNotes ? `<p style="font-family:sans-serif;font-size:12px;margin-top:12px;"><strong>Notes:</strong> ${cancelNotes}</p>` : ""}
</div>
<div class="ftr">
  ${siteBrand.name} · ${siteContact.email} · ${siteContact.phoneDisplay}
</div>
<script>window.onload=function(){window.print();}</script>
</body></html>`);
    win.document.close();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#231F1D] dark:text-white">
            Cancellation Penalty Calculator &amp; Credit Note (MH-04)
          </h3>
          <p className="text-[11px] text-[#5E524A] dark:text-zinc-400">
            Active Slab: <strong>{math.matchedSlab.label}</strong>
            {math.daysBeforeDeparture !== null
              ? ` (${math.daysBeforeDeparture} days to departure)`
              : " (Departure date unset)"}
          </p>
        </div>
        <button
          type="button"
          onClick={handlePrintCancellationPdf}
          className="rounded-lg bg-[#F36523] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#DF5616]"
        >
          Print Cancellation Summary PDF
        </button>
      </div>

      {/* Reference Slabs */}
      <div className="flex flex-wrap gap-2">
        {DEFAULT_CANCELLATION_SLABS.map((s) => (
          <span
            key={s.id}
            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${
              math.matchedSlab.id === s.id
                ? "border-[#F36523] bg-[#F36523] text-white"
                : "border-[#EADFD2] bg-[#FAF7F1] text-[#5E524A] dark:border-white/10 dark:bg-white/5 dark:text-zinc-400"
            }`}
          >
            {s.label}
          </span>
        ))}
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      <form onSubmit={handleSaveCancellation} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-[11px] font-semibold">
          <span>Vendor Recoverable (₹)</span>
          <input
            type="number"
            min={0}
            value={vendorRecoverable}
            onChange={(e) => setVendorRecoverable(e.target.value)}
            className="w-full rounded-lg border border-[#EADFD2] bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#161413]"
          />
        </label>
        <label className="space-y-1 text-[11px] font-semibold">
          <span>Supplier Penalty (₹)</span>
          <input
            type="number"
            min={0}
            value={vendorPenalty}
            onChange={(e) => setVendorPenalty(e.target.value)}
            className="w-full rounded-lg border border-[#EADFD2] bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#161413]"
          />
        </label>
        <label className="space-y-1 text-[11px] font-semibold">
          <span>SMV Cancellation / Service Fee (₹)</span>
          <input
            type="number"
            min={0}
            value={smvFee}
            onChange={(e) => setSmvFee(e.target.value)}
            className="w-full rounded-lg border border-[#EADFD2] bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#161413]"
          />
        </label>
        <label className="space-y-1 text-[11px] font-semibold">
          <span>GST on SMV Fee (%)</span>
          <input
            type="number"
            min={0}
            max={28}
            value={gstRatePct}
            onChange={(e) => setGstRatePct(e.target.value)}
            className="w-full rounded-lg border border-[#EADFD2] bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#161413]"
          />
        </label>
        <label className="space-y-1 text-[11px] font-semibold sm:col-span-2">
          <span>Cancellation Notes / Credit Note Reason</span>
          <textarea
            rows={2}
            value={cancelNotes}
            onChange={(e) => setCancelNotes(e.target.value)}
            placeholder="Supplier confirmation refs, credit note instructions..."
            className="w-full rounded-lg border border-[#EADFD2] bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#161413]"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F5951C]/40 bg-[#FFF8EE] p-3 dark:bg-[#F5951C]/10 sm:col-span-2">
          <div>
            <p className="text-[10px] font-bold uppercase text-[#B84B14] dark:text-[#F5951C]">
              Net Refundable to Client
            </p>
            <p className="text-lg font-bold text-[#231F1D] dark:text-white">
              {fmtInr(math.netRefundAmount)}{" "}
              <span className="text-[11px] font-normal text-[#5E524A] dark:text-zinc-400">
                (incl. GST on fee: {fmtInr(math.gstAmount)})
              </span>
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-[11px] font-semibold">
            <input
              type="checkbox"
              checked={markCancelled}
              onChange={(e) => setMarkCancelled(e.target.checked)}
              className="h-4 w-4 accent-[#F36523]"
            />
            Move trip stage to Lost / Cancelled
          </label>
        </div>

        <div className="sm:col-span-2 flex justify-end">
          <button
            type="submit"
            disabled={savingCancel}
            className="rounded-lg bg-[#F5951C] px-4 py-2 text-xs font-bold text-[#231F1D] hover:bg-[#F36523] hover:text-white disabled:opacity-50"
          >
            {savingCancel ? "Saving..." : "Save Calculation & Trigger Finance Credit Note Task"}
          </button>
        </div>
      </form>

      {cancelHistory.length > 0 && (
        <div className="rounded-xl border border-[#EADFD2] bg-white p-3 dark:border-white/10 dark:bg-white/5">
          <p className="mb-2 text-[11px] font-bold uppercase text-[#6E6259] dark:text-zinc-400">
            Recorded Cancellation Calculations ({cancelHistory.length})
          </p>
          <ul className="space-y-1.5 text-[11px]">
            {cancelHistory.map((c) => (
              <li key={String(c.id)} className="flex justify-between gap-2 border-b border-[#F1E7DB] pb-1 dark:border-white/10">
                <span>
                  {String(c.cancellation_date)} · {String(c.slab_label)}
                </span>
                <strong>Net Refund: {fmtInr(Number(c.net_refund_amount || 0))}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
