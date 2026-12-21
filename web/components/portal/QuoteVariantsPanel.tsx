"use client";

import React, { useEffect, useState } from "react";
import { siteBrand } from "@/config/brand.config";
import { siteContact } from "@/config/contact.config";
import type { QuoteOptionTier } from "@/lib/portal/r172-variants-feedback";

interface QuoteVariantsPanelProps {
  trip: Record<string, any>;
  onRefresh: () => Promise<void> | void;
}

const DEFAULT_OPTIONS: QuoteOptionTier[] = [
  {
    tierLabel: "Option A — Signature",
    title: "Curated 4-Star Premier",
    stayCategory: "4-Star Premier",
    landJourneyTotal: 0,
    flightsTrainTotal: 0,
    totalPrice: 0,
    inclusions: "All-In Curated Land Journey + private transfers + breakfast",
  },
  {
    tierLabel: "Option B — Premier",
    title: "Curated 5-Star Signature",
    stayCategory: "5-Star Signature",
    landJourneyTotal: 0,
    flightsTrainTotal: 0,
    totalPrice: 0,
    inclusions: "All-In Curated Land Journey + signature heritage stays + private transfers",
  },
];

export function QuoteVariantsPanel({ trip, onRefresh }: QuoteVariantsPanelProps) {
  const [versions, setVersions] = useState<Array<Record<string, any>>>([]);
  const [travelDatesLabel, setTravelDatesLabel] = useState<string>(
    trip.start_date && trip.end_date ? `${trip.start_date} to ${trip.end_date}` : trip.travel_month || ""
  );
  const [paxSummary, setPaxSummary] = useState<string>(
    `${trip.adults_count || 2} Adults${trip.children_count ? `, ${trip.children_count} Children` : ""}`
  );
  const [options, setOptions] = useState<QuoteOptionTier[]>(() => {
    const baseLand = Number(trip.land_journey_total || trip.quote_price || 0);
    const baseFlights = Number(trip.flights_train_total || 0);
    return DEFAULT_OPTIONS.map((o, idx) =>
      idx === 0
        ? { ...o, landJourneyTotal: baseLand, flightsTrainTotal: baseFlights, totalPrice: baseLand + baseFlights }
        : o
    );
  });
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!trip?.id) return;
    fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/quote-versions`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.versions) setVersions(d.versions);
      })
      .catch(() => {});
  }, [trip?.id]);

  function updateOption(idx: number, patch: Partial<QuoteOptionTier>) {
    setOptions((prev) =>
      prev.map((opt, i) => {
        if (i !== idx) return opt;
        const next = { ...opt, ...patch };
        next.totalPrice = Number(next.landJourneyTotal || 0) + Number(next.flightsTrainTotal || 0);
        return next;
      })
    );
  }

  async function handleSaveSnapshot(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/quote-versions`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ travelDatesLabel, paxSummary, options }),
      });
      const d = await res.json();
      if (res.ok && d.ok && d.version) {
        setVersions((prev) => [d.version, ...prev]);
        setNotice(`Saved immutable Proposal v${d.version.version_number} (${d.version.diff_summary}).`);
        await onRefresh();
      } else {
        setNotice(d.message || "Failed to save snapshot.");
      }
    } finally {
      setSaving(false);
    }
  }

  function handlePrintComparisonPdf() {
    const win = window.open("", "_blank", "width=900,height=950");
    if (!win) return;
    const colsHtml = options
      .map(
        (opt) => `<div class="opt">
          <h3>${opt.tierLabel}</h3>
          <p class="sub">${opt.title} (${opt.stayCategory})</p>
          <p><strong>All-In Curated Land Journey:</strong> ₹${Number(opt.landJourneyTotal || 0).toLocaleString("en-IN")}</p>
          <p><strong>Indicative Flights/Train (at actuals):</strong> ₹${Number(opt.flightsTrainTotal || 0).toLocaleString("en-IN")}</p>
          <p class="tot">Total Indicative Investment: ₹${Number(opt.totalPrice || 0).toLocaleString("en-IN")}</p>
          <p class="inc">${opt.inclusions}</p>
        </div>`
      )
      .join("");
    win.document.write(`<!doctype html>
<html><head><title>Proposal Comparison — ${trip.deal_reference_id || "SMV"}</title>
<style>
  body { font-family: Georgia, serif; color: #231F1D; margin: 28px; }
  .hdr { background: #231F1D; color: #FAF7F1; padding: 16px 22px; display: flex; justify-content: space-between; align-items: center; border-radius: 8px; }
  .hdr img { height: 34px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; margin-top: 20px; }
  .opt { border: 1px solid #EADFD2; border-radius: 10px; padding: 16px; background: #FAF7F1; font-family: sans-serif; font-size: 13px; }
  .opt h3 { font-family: Georgia, serif; color: #F36523; margin: 0 0 4px; }
  .sub { font-weight: bold; margin: 0 0 10px; }
  .tot { font-size: 15px; font-weight: bold; color: #231F1D; border-top: 1px solid #EADFD2; padding-top: 8px; }
  .inc { font-size: 12px; color: #5E524A; }
  .ftr { margin-top: 24px; font-size: 11px; color: #5E524A; border-top: 1px solid #EADFD2; padding-top: 10px; }
</style></head><body>
<div class="hdr">
  <img src="${window.location.origin}${siteBrand.assets.headerDarkSurface}" alt="Search My Vacation" />
  <div style="color:#F5951C;font-size:12px;">More than a trip, It’s an Experience.</div>
</div>
<h2 style="margin-top:20px;">Curated Journey Options — ${trip.destination || ""}</h2>
<p style="font-family:sans-serif;font-size:12px;"><strong>Dates:</strong> ${travelDatesLabel || "TBD"} &nbsp;|&nbsp; <strong>Travellers:</strong> ${paxSummary}</p>
<div class="grid">${colsHtml}</div>
<div class="ftr">${siteBrand.name} · ${siteContact.email} · ${siteContact.phoneDisplay}</div>
<script>window.onload=function(){window.print();}</script>
</body></html>`);
    win.document.close();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#231F1D] dark:text-white">
            Multi-Option Quote Variants &amp; Version Diffs (NH-02)
          </h3>
          <p className="text-[11px] text-[#5E524A] dark:text-zinc-400">
            Compare curated tiers using RAAHI-02 Two-Bucket pricing and save immutable snapshots (v1, v2, v3).
          </p>
        </div>
        <button
          type="button"
          onClick={handlePrintComparisonPdf}
          className="rounded-lg bg-[#F36523] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#DF5616]"
        >
          Print Multi-Option Proposal PDF
        </button>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <form onSubmit={handleSaveSnapshot} className="space-y-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-xs">
          <input
            type="text"
            value={travelDatesLabel}
            onChange={(e) => setTravelDatesLabel(e.target.value)}
            placeholder="Travel Dates Label"
            className="rounded-lg border border-[#EADFD2] bg-white px-3 py-2 dark:border-white/15 dark:bg-[#161413]"
          />
          <input
            type="text"
            value={paxSummary}
            onChange={(e) => setPaxSummary(e.target.value)}
            placeholder="Travellers Summary (e.g., 2 Adults, 1 Child)"
            className="rounded-lg border border-[#EADFD2] bg-white px-3 py-2 dark:border-white/15 dark:bg-[#161413]"
          />
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {options.map((opt, idx) => (
            <div
              key={idx}
              className="space-y-2 rounded-xl border border-[#EADFD2] bg-[#FAF7F1] p-3.5 text-xs dark:border-white/10 dark:bg-white/5"
            >
              <input
                type="text"
                value={opt.tierLabel}
                onChange={(e) => updateOption(idx, { tierLabel: e.target.value })}
                className="w-full rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 font-bold dark:border-white/15 dark:bg-[#161413]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={opt.stayCategory}
                  onChange={(e) => updateOption(idx, { stayCategory: e.target.value })}
                  placeholder="Stay Tier"
                  className="rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161413]"
                />
                <input
                  type="text"
                  value={opt.title}
                  onChange={(e) => updateOption(idx, { title: e.target.value })}
                  placeholder="Option Title"
                  className="rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161413]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold">Land Journey (₹)</span>
                  <input
                    type="number"
                    min={0}
                    value={opt.landJourneyTotal}
                    onChange={(e) => updateOption(idx, { landJourneyTotal: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161413]"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[10px] font-semibold">Indicative Flights/Train (₹)</span>
                  <input
                    type="number"
                    min={0}
                    value={opt.flightsTrainTotal}
                    onChange={(e) => updateOption(idx, { flightsTrainTotal: Number(e.target.value) })}
                    className="w-full rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161413]"
                  />
                </label>
              </div>
              <input
                type="text"
                value={opt.inclusions}
                onChange={(e) => updateOption(idx, { inclusions: e.target.value })}
                placeholder="Key inclusions (Two-Bucket safe)..."
                className="w-full rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161413]"
              />
              <p className="text-right text-xs font-bold text-[#F36523]">
                Total: ₹{opt.totalPrice.toLocaleString("en-IN")}
              </p>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#F5951C] px-4 py-2 text-xs font-bold text-[#231F1D] hover:bg-[#F36523] hover:text-white disabled:opacity-50"
          >
            {saving ? "Saving..." : "+ Save Immutable Snapshot (v" + (versions.length + 1) + ")"}
          </button>
        </div>
      </form>

      {versions.length > 0 && (
        <div className="space-y-2 rounded-xl border border-[#EADFD2] bg-white p-3.5 text-xs dark:border-white/10 dark:bg-white/5">
          <p className="text-[11px] font-bold uppercase text-[#6E6259] dark:text-zinc-400">
            Immutable Revision History ({versions.length})
          </p>
          {versions.map((v) => (
            <div
              key={String(v.id)}
              className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1E7DB] py-1.5 dark:border-white/10"
            >
              <div>
                <span className="rounded-full bg-[#F36523]/15 px-2 py-0.5 font-bold text-[#F36523]">
                  v{String(v.version_number)}
                </span>{" "}
                <span className="font-semibold">{String(v.diff_summary)}</span>
              </div>
              <span className="text-[10px] text-[#6E6259] dark:text-zinc-400">
                {String(v.created_at).slice(0, 10)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
