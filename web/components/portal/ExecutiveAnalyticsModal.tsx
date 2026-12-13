"use client";

import { useCallback, useEffect, useState } from "react";

interface ExecutiveAnalyticsModalProps {
  isOpen: boolean;
  callerEmail: string;
  onClose: () => void;
}

export function ExecutiveAnalyticsModal({
  isOpen,
  callerEmail,
  onClose,
}: ExecutiveAnalyticsModalProps) {
  const [data, setData] = useState<any>(null);
  const [channel, setChannel] = useState("all");
  const [loading, setLoading] = useState(false);

  const loadAnalytics = useCallback(async () => {
    if (!isOpen || !callerEmail) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/portal/crm/analytics?channel=${encodeURIComponent(channel)}`, {
        headers: { "x-staff-email": callerEmail },
        cache: "no-store",
      });
      const d = await res.json();
      if (d.ok) setData(d);
    } finally {
      setLoading(false);
    }
  }, [isOpen, callerEmail, channel]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  async function handleExportCsv() {
    const res = await fetch(`/api/portal/crm/analytics?format=csv&channel=${encodeURIComponent(channel)}`, {
      headers: { "x-staff-email": callerEmail },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smv-executive-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F263A] px-6 py-4 text-white dark:border-slate-700">
          <div>
            <h2 className="text-lg font-bold">Role-Scoped Executive Analytics (CRM-17-11 / US-015)</h2>
            <p className="text-xs text-slate-300">
              Tiered visibility: Executive Margin &amp; Cashflow (Admin), Scoped Funnel &amp; Schedules (Privilege), Personal Pipeline (Desk).
            </p>
          </div>
          <div className="flex items-center gap-2">
            {data?.tier === "executive" && (
              <button
                onClick={handleExportCsv}
                className="rounded-lg bg-[#F5951C] px-3 py-1.5 text-xs font-bold text-[#0F172A] hover:bg-[#e08515]"
              >
                Export CSV
              </button>
            )}
            <button
              onClick={onClose}
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/50">
          <span className="font-semibold uppercase text-slate-600 dark:text-slate-300">
            Access Tier: {data?.tier || "..."}
          </span>
          <select
            value={channel}
            onChange={(e) => setChannel(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 dark:border-slate-600 dark:bg-slate-900"
          >
            <option value="all">All Channels</option>
            <option value="DIRECT">DIRECT (DDSMV)</option>
            <option value="VENDOR">VENDOR (VDSMV)</option>
          </select>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {loading || !data ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading analytics...</div>
          ) : data.tier === "desk_user" ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {[
                { label: "My Assigned Leads", val: data.personalPipeline.totalAssigned },
                { label: "Active Enquiries", val: data.personalPipeline.enquiries },
                { label: "Quotes Sent", val: data.personalPipeline.quotesSent },
                { label: "Booked / In Travel", val: data.personalPipeline.bookedWon },
                { label: "Upcoming Departures", val: data.personalPipeline.upcomingDepartures },
              ].map((kpi) => (
                <div key={kpi.label} className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                  <span className="block text-[10px] uppercase text-slate-500">{kpi.label}</span>
                  <strong className="mt-1 block text-xl font-extrabold text-slate-900 dark:text-white">{kpi.val}</strong>
                </div>
              ))}
            </div>
          ) : (
            <>
              {data.margins && (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                    <span className="block text-[10px] uppercase text-slate-500">Gross Booking Value</span>
                    <strong className="mt-1 block text-lg font-extrabold">₹{data.margins.totalQuotePrice.toLocaleString("en-IN")}</strong>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                    <span className="block text-[10px] uppercase text-slate-500">Net Profit ({data.margins.avgMarginPercent}%)</span>
                    <strong className="mt-1 block text-lg font-extrabold text-emerald-700 dark:text-emerald-400">
                      ₹{data.margins.totalNetProfit.toLocaleString("en-IN")}
                    </strong>
                  </div>
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60">
                    <span className="block text-[10px] uppercase text-slate-500">5% Margin-Inclusive GST</span>
                    <strong className="mt-1 block text-lg font-extrabold">₹{data.margins.totalGstAmount.toLocaleString("en-IN")}</strong>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {data.cashflow && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800 dark:bg-emerald-950/30">
                    <span className="block text-[10px] uppercase text-emerald-700 dark:text-emerald-300">Collected Deposits</span>
                    <strong className="mt-1 block text-base font-extrabold">₹{data.cashflow.totalCollected.toLocaleString("en-IN")}</strong>
                  </div>
                )}
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
                  <span className="block text-[10px] uppercase text-amber-700 dark:text-amber-300">Client Receivables</span>
                  <strong className="mt-1 block text-base font-extrabold">
                    ₹{(data.cashflow?.totalReceivable ?? data.schedules?.totalReceivable ?? 0).toLocaleString("en-IN")}
                  </strong>
                </div>
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-800 dark:bg-sky-950/30">
                  <span className="block text-[10px] uppercase text-sky-700 dark:text-sky-300">Vendor Payables</span>
                  <strong className="mt-1 block text-base font-extrabold">
                    ₹{(data.cashflow?.totalVendorPayable ?? data.schedules?.totalVendorPayable ?? 0).toLocaleString("en-IN")}
                  </strong>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 dark:border-rose-800 dark:bg-rose-950/30">
                  <span className="block text-[10px] uppercase text-rose-700 dark:text-rose-300">Overdue Payouts</span>
                  <strong className="mt-1 block text-base font-extrabold">
                    ₹{(data.cashflow?.overdueVendorPayable ?? data.schedules?.overdueVendorPayable ?? 0).toLocaleString("en-IN")}
                  </strong>
                </div>
              </div>

              {data.funnel && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 dark:border-slate-700 dark:bg-slate-800/40">
                  <div className="flex items-center justify-between font-bold">
                    <span>Conversion Funnel ({data.funnel.totalDeals} Deals)</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      Win Rate: {data.funnel.conversionRatePercent}%
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(data.funnel.stageCounts || {}).map(([stage, count]) => (
                      <span key={stage} className="rounded-lg bg-slate-100 px-3 py-1.5 font-semibold dark:bg-slate-700">
                        {stage}: <strong>{String(count)}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
