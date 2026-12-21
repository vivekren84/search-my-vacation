"use client";

import React, { useEffect, useState } from "react";
import {
  buildAvailabilityCheckDraft,
  computeBufferedInrCost,
  getRateCardValidityStatus,
  SUPPORTED_FX_CURRENCIES,
} from "@/lib/portal/r172-ontrip-fx";

interface TripFxCostingPanelProps {
  trip: Record<string, any>;
  onRefresh: () => Promise<void> | void;
}

export function TripFxCostingPanel({ trip, onRefresh }: TripFxCostingPanelProps) {
  const [fxQuotes, setFxQuotes] = useState<Array<Record<string, any>>>([]);
  const [vendorsWithRateCards, setVendorsWithRateCards] = useState<Array<Record<string, any>>>([]);
  const [vendorSearch, setVendorSearch] = useState("");

  // FX Costing form state
  const [vendorName, setVendorName] = useState("");
  const [currency, setCurrency] = useState<string>("USD");
  const [foreignAmount, setForeignAmount] = useState("");
  const [spotRate, setSpotRate] = useState("");
  const [bufferPct, setBufferPct] = useState("2");
  const [expiryDate, setExpiryDate] = useState("");
  const [savingFx, setSavingFx] = useState(false);

  useEffect(() => {
    if (!trip?.id) return;
    fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/fx-quotes`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.fxQuotes) setFxQuotes(d.fxQuotes);
      })
      .catch(() => {});
  }, [trip?.id]);

  useEffect(() => {
    const q = vendorSearch.trim();
    const url = q
      ? `/api/portal/crm/vendors?query=${encodeURIComponent(q)}`
      : "/api/portal/crm/vendors";
    fetch(url, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.vendors) setVendorsWithRateCards(d.vendors.slice(0, 8));
      })
      .catch(() => {});
  }, [vendorSearch]);

  const preview = computeBufferedInrCost({
    foreignAmount: Number(foreignAmount || 0),
    spotRate: Number(spotRate || 0),
    bufferPct: Number(bufferPct || 0),
  });

  async function handleSaveFx(e: React.FormEvent) {
    e.preventDefault();
    if (!vendorName.trim() || Number(foreignAmount) <= 0 || Number(spotRate) <= 0) return;
    setSavingFx(true);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/fx-quotes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vendorName: vendorName.trim(),
          currency,
          foreignAmount: Number(foreignAmount),
          spotRate: Number(spotRate),
          bufferPct: Number(bufferPct || 2),
          expiryDate: expiryDate || null,
        }),
      });
      const d = await res.json();
      if (res.ok && d.ok && d.fxQuote) {
        setFxQuotes((prev) => [d.fxQuote, ...prev]);
        setVendorName("");
        setForeignAmount("");
        setSpotRate("");
        setExpiryDate("");
        await onRefresh();
      }
    } finally {
      setSavingFx(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* NH-01B: Trip-Specific FX Costing Sheet */}
      <div className="space-y-3 rounded-xl border border-[#EADFD2] bg-[#FAF7F1] p-4 dark:border-white/10 dark:bg-white/5">
        <div>
          <h3 className="text-sm font-bold text-[#231F1D] dark:text-white">
            Trip-Specific FX Costing Sheet (NH-01B)
          </h3>
          <p className="text-[11px] text-[#5E524A] dark:text-zinc-400">
            Convert foreign DMC / dynamic hotel quotes with FX buffer % into INR feeding RAAHI-02 Two-Bucket display.
          </p>
        </div>

        <form onSubmit={handleSaveFx} className="grid grid-cols-2 gap-2.5 sm:grid-cols-6 text-xs">
          <input
            type="text"
            required
            placeholder="Vendor / DMC Name *"
            value={vendorName}
            onChange={(e) => setVendorName(e.target.value)}
            className="col-span-2 rounded-lg border border-[#EADFD2] bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#161413]"
          />
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value)}
            className="rounded-lg border border-[#EADFD2] bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#161413]"
          >
            {SUPPORTED_FX_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="number"
            step="0.01"
            min={0}
            required
            placeholder="Foreign Amt *"
            value={foreignAmount}
            onChange={(e) => setForeignAmount(e.target.value)}
            className="rounded-lg border border-[#EADFD2] bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#161413]"
          />
          <input
            type="number"
            step="0.01"
            min={0}
            required
            placeholder="Spot Rate ₹ *"
            value={spotRate}
            onChange={(e) => setSpotRate(e.target.value)}
            className="rounded-lg border border-[#EADFD2] bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#161413]"
          />
          <input
            type="number"
            step="0.1"
            min={0}
            max={25}
            placeholder="Buffer %"
            value={bufferPct}
            onChange={(e) => setBufferPct(e.target.value)}
            className="rounded-lg border border-[#EADFD2] bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#161413]"
          />
          <input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            title="Quote Expiry Date"
            className="col-span-2 rounded-lg border border-[#EADFD2] bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#161413]"
          />
          <div className="col-span-2 flex items-center text-xs font-bold text-[#F36523]">
            Buffered INR: ₹{preview.inrCost.toLocaleString("en-IN")}
          </div>
          <button
            type="submit"
            disabled={savingFx}
            className="col-span-2 rounded-lg bg-[#F36523] px-3 py-2 font-bold text-white hover:bg-[#DF5616] disabled:opacity-50"
          >
            {savingFx ? "Saving..." : "+ Save FX Quote"}
          </button>
        </form>

        {fxQuotes.length > 0 && (
          <div className="space-y-1.5 pt-2">
            {fxQuotes.map((fq) => (
              <div
                key={String(fq.id)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#EADFD2] bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-[#161413]"
              >
                <div>
                  <strong>{String(fq.vendor_name)}</strong> · {String(fq.currency)}{" "}
                  {Number(fq.foreign_amount).toLocaleString()} @ ₹{Number(fq.spot_rate)} (+
                  {Number(fq.buffer_pct)}%)
                  {fq.expiry_date ? ` · Expires ${String(fq.expiry_date)}` : ""}
                </div>
                <strong className="text-[#F36523]">
                  ₹{Number(fq.inr_cost || 0).toLocaleString("en-IN")}
                </strong>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* NH-01A: Vendor Google Drive Rate-Card PDF Links & Validity */}
      <div className="space-y-3 rounded-xl border border-[#EADFD2] bg-white p-4 dark:border-white/10 dark:bg-white/5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#231F1D] dark:text-white">
              Vendor Google Drive Rate Cards (NH-01A)
            </h3>
            <p className="text-[11px] text-[#5E524A] dark:text-zinc-400">
              Link-only PDF lookup (zero duplicate room/meal tables).{" "}
              <span className="font-semibold text-[#B84B14] dark:text-[#F5951C]">
                Indicative — Re-confirm Availability &amp; Rate
              </span>
            </p>
          </div>
          <input
            type="text"
            value={vendorSearch}
            onChange={(e) => setVendorSearch(e.target.value)}
            placeholder="Search Vetted Vendors..."
            className="rounded-lg border border-[#EADFD2] bg-[#FAF7F1] px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#161413]"
          />
        </div>

        <div className="space-y-2">
          {vendorsWithRateCards.map((v) => {
            const validity = getRateCardValidityStatus(v.valid_to);
            const draft = buildAvailabilityCheckDraft({
              vendorName: v.name,
              destination: trip.destination,
              startDate: trip.start_date,
              endDate: trip.end_date,
            });
            const phoneDigits = String(v.phone || "").replace(/\D/g, "");
            const waHref = phoneDigits
              ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(draft)}`
              : `mailto:${encodeURIComponent(v.email || "bookings@searchmyvacation.com")}?subject=${encodeURIComponent(`Availability Check — ${trip.destination || "SMV Trip"}`)}&body=${encodeURIComponent(draft)}`;

            return (
              <div
                key={v.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F1E7DB] bg-[#FAF7F1] px-3 py-2 text-xs dark:border-white/10 dark:bg-[#161413]"
              >
                <div>
                  <p className="font-bold">
                    {v.name}{" "}
                    <span
                      className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        validity.status === "active"
                          ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : validity.status === "expiring_soon"
                            ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : validity.status === "expired"
                              ? "bg-rose-500/15 text-rose-700 dark:text-rose-300"
                              : "bg-black/10 text-[#5E524A] dark:bg-white/10 dark:text-zinc-400"
                      }`}
                    >
                      {validity.label}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#5E524A] dark:text-zinc-400">
                    {v.destination || "Pan-India"} · {v.category || "Vendor"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {v.rate_card_url ? (
                    <a
                      href={v.rate_card_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-lg bg-[#F36523] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#DF5616]"
                    >
                      Open Rate Card
                    </a>
                  ) : (
                    <span className="text-[10px] italic text-[#6E6259] dark:text-zinc-500">
                      No Drive PDF linked
                    </span>
                  )}
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="rounded-lg border border-[#F5951C]/50 px-2.5 py-1 text-[11px] font-bold text-[#B84B14] hover:bg-[#F5951C]/15 dark:text-[#F5951C]"
                  >
                    Check Availability
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
