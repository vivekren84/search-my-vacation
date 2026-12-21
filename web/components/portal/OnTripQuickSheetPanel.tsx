"use client";

import React, { useEffect, useState } from "react";
import { siteBrand } from "@/config/brand.config";
import { siteContact } from "@/config/contact.config";

interface OnTripQuickSheetPanelProps {
  trip: Record<string, any>;
  customer: Record<string, any> | null;
  bookings: Array<Record<string, any>>;
  balanceDue: number;
  onRefresh: () => Promise<void> | void;
}

export function OnTripQuickSheetPanel({
  trip,
  customer,
  bookings,
  balanceDue,
  onRefresh,
}: OnTripQuickSheetPanelProps) {
  const [amendments, setAmendments] = useState<Array<Record<string, any>>>([]);
  const [incidentType, setIncidentType] = useState("On-Trip Amendment");
  const [description, setDescription] = useState("");
  const [costDelta, setCostDelta] = useState("0");
  const [emergencyVerified, setEmergencyVerified] = useState<boolean>(
    Boolean(trip.emergency_contact_verified)
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!trip?.id) return;
    fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/ontrip`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.amendments) setAmendments(d.amendments);
      })
      .catch(() => {});
  }, [trip?.id]);

  async function handleToggleEmergency(nextVal: boolean) {
    setEmergencyVerified(nextVal);
    await fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/ontrip`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emergencyContactVerified: nextVal }),
    }).catch(() => {});
    await onRefresh();
  }

  async function handleLogAmendment(e: React.FormEvent) {
    e.preventDefault();
    if (!description.trim()) return;
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/ontrip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          incidentType,
          description: description.trim(),
          costDeltaInr: Number(costDelta || 0),
        }),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        setDescription("");
        setCostDelta("0");
        setNotice("On-trip amendment logged and linked to Trip P&L & Variance.");
        setAmendments((prev) => [d.amendment, ...prev]);
        await onRefresh();
      } else {
        setNotice(d.message || "Unable to log amendment.");
      }
    } finally {
      setSaving(false);
    }
  }

  function handlePrintRoadbook() {
    const win = window.open("", "_blank", "width=900,height=950");
    if (!win) return;
    const rowsHtml = bookings
      .filter((b) => b.booking_status !== "Cancelled")
      .map(
        (b) => `<tr>
          <td>${b.booking_type || "—"}</td>
          <td>${b.client_facing_title || "—"}</td>
          <td>${b.confirmation_ref || "Pending"}</td>
          <td>${b.start_date || "—"} to ${b.end_date || "—"}</td>
          <td>${b.operational_notes || "—"}</td>
        </tr>`
      )
      .join("");
    win.document.write(`<!doctype html>
<html><head><title>On-Trip Roadbook — ${trip.deal_reference_id || "SMV"}</title>
<style>
  body { font-family: Georgia, serif; color: #231F1D; margin: 28px; }
  .hdr { background: #231F1D; color: #FAF7F1; padding: 16px 22px; display: flex; justify-content: space-between; align-items: center; border-radius: 8px; }
  .hdr img { height: 34px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; font-family: sans-serif; font-size: 12px; }
  th, td { padding: 9px 10px; border-bottom: 1px solid #EADFD2; text-align: left; }
  th { background: #FDE7D6; }
  .meta { background: #FAF7F1; border: 1px solid #EADFD2; padding: 12px 16px; border-radius: 8px; margin-top: 16px; font-family: sans-serif; font-size: 12px; }
</style></head><body>
<div class="hdr">
  <img src="${window.location.origin}${siteBrand.assets.headerDarkSurface}" alt="Search My Vacation" />
  <div style="color:#F5951C;font-size:12px;">On-Trip Roadbook</div>
</div>
<h2 style="margin-top:20px;color:#F36523;">${trip.destination || "Journey"} — ${trip.deal_reference_id || ""}</h2>
<div class="meta">
  <strong>Guest:</strong> ${customer?.primary_name || "Traveller"} (${customer?.primary_mobile || "—"}) &nbsp;|&nbsp;
  <strong>Dates:</strong> ${trip.start_date || "TBD"} to ${trip.end_date || "TBD"} &nbsp;|&nbsp;
  <strong>SMV 24/7 Support:</strong> ${siteContact.phoneDisplay}
</div>
<table>
  <tr><th>Type</th><th>Service / Property</th><th>PNR / Confirmation</th><th>Dates</th><th>Contacts &amp; Notes</th></tr>
  ${rowsHtml || '<tr><td colspan="5">No active allocations recorded.</td></tr>'}
</table>
<script>window.onload=function(){window.print();}</script>
</body></html>`);
    win.document.close();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-[#231F1D] dark:text-white">
            On-Trip Quick Sheet (MH-06)
          </h3>
          <p className="text-[11px] text-[#5E524A] dark:text-zinc-400">
            Live confirmations, emergency contacts, balance check &amp; amendment log inside existing Kanban cards.
          </p>
        </div>
        <button
          type="button"
          onClick={handlePrintRoadbook}
          className="rounded-lg bg-[#F36523] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#DF5616]"
        >
          Print / PDF Roadbook
        </button>
      </div>

      {/* Balance Due & Emergency Contact Strip */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div
          className={`rounded-xl border p-3 ${
            balanceDue > 0
              ? "border-amber-500/40 bg-amber-500/10"
              : "border-emerald-500/35 bg-emerald-500/10"
          }`}
        >
          <p className="text-[10px] font-bold uppercase text-[#5E524A] dark:text-zinc-300">
            Pre-Departure / On-Trip Balance Check
          </p>
          <p className="mt-0.5 text-sm font-bold">
            {balanceDue > 0
              ? `Balance Due: ₹${balanceDue.toLocaleString("en-IN")}`
              : "Settled (₹0 Due)"}
          </p>
        </div>

        <label className="flex items-center gap-2.5 rounded-xl border border-[#EADFD2] bg-[#FAF7F1] p-3 text-xs font-semibold dark:border-white/10 dark:bg-white/5 cursor-pointer">
          <input
            type="checkbox"
            checked={emergencyVerified}
            onChange={(e) => handleToggleEmergency(e.target.checked)}
            className="h-4 w-4 accent-[#F36523]"
          />
          <span>
            Emergency Contacts Verified ({customer?.primary_mobile || "Client Mobile"} &amp; Local DMC)
          </span>
        </label>
      </div>

      {/* Active Confirmations & Contacts */}
      <div className="rounded-xl border border-[#EADFD2] bg-white p-3.5 dark:border-white/10 dark:bg-white/5">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#6E6259] dark:text-zinc-400">
          Live Stays, Transfers &amp; PNRs ({bookings.filter((b) => b.booking_status !== "Cancelled").length})
        </p>
        <div className="space-y-2">
          {bookings
            .filter((b) => b.booking_status !== "Cancelled")
            .map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F1E7DB] bg-[#FAF7F1] px-3 py-2 text-xs dark:border-white/10 dark:bg-[#161413]"
              >
                <div>
                  <p className="font-bold">
                    {b.booking_type}: {b.client_facing_title}
                  </p>
                  <p className="text-[11px] text-[#5E524A] dark:text-zinc-400">
                    Vendor/DMC: {b.internal_vendor_dmc || "—"} · Notes: {b.operational_notes || "—"}
                  </p>
                </div>
                <span className="rounded-full bg-[#F5951C]/20 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#B84B14] dark:text-[#F5951C]">
                  Ref/PNR: {b.confirmation_ref || "Pending"}
                </span>
              </div>
            ))}
          {bookings.filter((b) => b.booking_status !== "Cancelled").length === 0 && (
            <p className="text-xs text-[#6E6259] dark:text-zinc-400">No active bookings yet.</p>
          )}
        </div>
      </div>

      {/* Log On-Trip Amendment / Incident */}
      {notice && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      <form
        onSubmit={handleLogAmendment}
        className="space-y-2.5 rounded-xl border border-[#EADFD2] bg-[#FAF7F1] p-3.5 dark:border-white/10 dark:bg-white/5"
      >
        <p className="text-[11px] font-bold uppercase tracking-wider text-[#231F1D] dark:text-white">
          Log On-Trip Amendment / Incident (Feeds MH-02 P&amp;L)
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
          <select
            value={incidentType}
            onChange={(e) => setIncidentType(e.target.value)}
            className="rounded-lg border border-[#EADFD2] bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#161413]"
          >
            <option value="On-Trip Amendment">On-Trip Amendment</option>
            <option value="Hotel Upgrade / Swap">Hotel Upgrade / Swap</option>
            <option value="Extra Cab / Transfer Day">Extra Cab / Transfer Day</option>
            <option value="Flight Delay / Reschedule">Flight Delay / Reschedule</option>
          </select>
          <input
            type="number"
            value={costDelta}
            onChange={(e) => setCostDelta(e.target.value)}
            placeholder="Cost Delta ₹ (e.g. 4500)"
            className="rounded-lg border border-[#EADFD2] bg-white px-2.5 py-2 dark:border-white/15 dark:bg-[#161413]"
          />
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#F5951C] px-3 py-2 font-bold text-[#231F1D] hover:bg-[#F36523] hover:text-white disabled:opacity-50"
          >
            {saving ? "Logging..." : "+ Log Amendment"}
          </button>
        </div>
        <input
          type="text"
          required
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="e.g., Extra cab day in Munnar due to late flight arrival — ₹4,500"
          className="w-full rounded-lg border border-[#EADFD2] bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#161413]"
        />
      </form>

      {amendments.length > 0 && (
        <div className="space-y-1.5 rounded-xl border border-[#EADFD2] bg-white p-3 text-xs dark:border-white/10 dark:bg-white/5">
          <p className="text-[11px] font-bold uppercase text-[#6E6259] dark:text-zinc-400">
            Logged On-Trip Amendments ({amendments.length})
          </p>
          {amendments.map((a) => (
            <div
              key={String(a.id)}
              className="flex items-center justify-between gap-2 border-b border-[#F1E7DB] py-1 dark:border-white/10"
            >
              <span>
                <strong>{String(a.incident_type)}:</strong> {String(a.description)}
              </span>
              <span className="shrink-0 font-bold text-[#F36523]">
                {Number(a.cost_delta_inr || 0) !== 0
                  ? `₹${Number(a.cost_delta_inr).toLocaleString("en-IN")}`
                  : "₹0"}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
