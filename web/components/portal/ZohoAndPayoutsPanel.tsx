"use client";

import { useCallback, useEffect, useState } from "react";

interface ZohoSyncStripProps {
  trip: {
    id: string;
    quote_expiry_date?: string | null;
    quote_status?: string | null;
    zoho_estimate_number?: string | null;
    zoho_salesorder_number?: string | null;
    zoho_invoice_number?: string | null;
    balance_due?: number | null;
    deal_stage?: string | null;
  };
  callerEmail: string;
  onSynced: (msg: string) => void;
}

export function ZohoSyncStrip({ trip, callerEmail, onSynced }: ZohoSyncStripProps) {
  const [expiryDate, setExpiryDate] = useState(
    trip.quote_expiry_date || new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)
  );
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function runZohoAction(action: "issue_quote" | "convert_sales_order" | "convert_invoice") {
    setBusyAction(action);
    setMsg(null);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/zoho-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify({
          action,
          quoteExpiryDate: action === "issue_quote" ? expiryDate : undefined,
        }),
      });
      const d = await res.json();
      setMsg(d.message || (d.ok ? "Synced." : "Sync failed."));
      if (d.ok) onSynced(d.message || "Zoho sync updated.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2.5 dark:border-white/10 dark:bg-white/5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-bold uppercase tracking-wider text-[11px] text-[#1E3A5F] dark:text-[#F5951C]">
          Zoho Books Lifecycle (CRM-17-08)
        </span>
        <span className="font-mono text-[11px] text-slate-600 dark:text-zinc-300">
          QT: {trip.zoho_estimate_number || "—"} → SO: {trip.zoho_salesorder_number || "—"} → INV:{" "}
          {trip.zoho_invoice_number || "—"}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1.5 text-[11px] font-semibold">
          <span>Quote Expiry:</span>
          <input
            type="date"
            value={expiryDate}
            onChange={(e) => setExpiryDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-white/15 dark:bg-black/30"
          />
        </label>
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => runZohoAction("issue_quote")}
          className="rounded-lg bg-[#1E3A5F] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#162d4a] disabled:opacity-50"
        >
          {busyAction === "issue_quote" ? "Syncing..." : "Issue Quote (QT)"}
        </button>
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => runZohoAction("convert_sales_order")}
          className="rounded-lg border border-[#1E3A5F] px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F] dark:border-[#F5951C] dark:text-[#F5951C] disabled:opacity-50"
        >
          {busyAction === "convert_sales_order" ? "Syncing..." : "Convert SO"}
        </button>
        <button
          type="button"
          disabled={busyAction !== null || Number(trip.balance_due ?? 0) > 0}
          onClick={() => runZohoAction("convert_invoice")}
          title={Number(trip.balance_due ?? 0) > 0 ? "Requires full payment (balance_due = ₹0)" : "Convert SO to Tax Invoice"}
          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
        >
          {busyAction === "convert_invoice" ? "Syncing..." : "Tax Invoice (INV)"}
        </button>
      </div>
      {msg && <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">{msg}</p>}
    </div>
  );
}

interface VendorPayoutsPanelProps {
  tripId: string;
  callerEmail: string;
  onUpdated: (msg: string) => void;
}

export function VendorPayoutsPanel({ tripId, callerEmail, onUpdated }: VendorPayoutsPanelProps) {
  const [bookings, setBookings] = useState<Array<Record<string, unknown>>>([]);
  const [payouts, setPayouts] = useState<Array<Record<string, unknown>>>([]);
  const [vendors, setVendors] = useState<Array<{ id: string; vendor_name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBookingId, setSelectedBookingId] = useState<string>("");
  const [trancheLabel, setTrancheLabel] = useState("Advance 30%");
  const [amountInr, setAmountInr] = useState("");
  const [dueDate, setDueDate] = useState(new Date().toISOString().slice(0, 10));
  const [utrRef, setUtrRef] = useState("");
  const [billOverride, setBillOverride] = useState("");
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/payouts`, {
        headers: { "x-staff-email": callerEmail },
        cache: "no-store",
      });
      const d = await res.json();
      if (d.ok) {
        setBookings(d.bookings || []);
        setPayouts(d.payouts || []);
        setVendors(d.vendors || []);
        if (!selectedBookingId && d.bookings?.[0]?.id) {
          setSelectedBookingId(String(d.bookings[0].id));
        }
      }
    } finally {
      setLoading(false);
    }
  }, [tripId, callerEmail, selectedBookingId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleAddTranche(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedBookingId || !amountInr) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/payouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify({
          action: "add_tranche",
          bookingId: selectedBookingId,
          trancheLabel,
          amountInr: Number(amountInr),
          dueDate,
          utrReference: utrRef || null,
          payoutStatus: utrRef ? "Paid" : "Scheduled",
        }),
      });
      if (res.ok) {
        setAmountInr("");
        setUtrRef("");
        await loadData();
        onUpdated("Added vendor payout tranche.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleMarkPaid(payoutId: string, bookingId: string) {
    setBusy(true);
    try {
      await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/payouts`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify({ payoutId, bookingId, payoutStatus: "Paid" }),
      });
      await loadData();
      onUpdated("Marked vendor payout tranche Paid.");
    } finally {
      setBusy(false);
    }
  }

  async function handleZohoVendorDoc(bookingId: string, action: "issue_po" | "create_bill") {
    setBusy(true);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/zoho-sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify({
          action,
          bookingId,
          billNumber: action === "create_bill" && billOverride.trim() ? billOverride.trim() : undefined,
        }),
      });
      const d = await res.json();
      await loadData();
      onUpdated(d.message || "Zoho vendor document updated.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="text-xs text-slate-500">Loading vendor payables ledger...</p>;
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-3 dark:border-white/10 dark:bg-white/5">
      <div className="flex items-center justify-between">
        <h4 className="font-bold uppercase tracking-wider text-[11px] text-[#1E3A5F] dark:text-[#F5951C]">
          Multi-Tranche Vendor Payables &amp; Zoho PO/Bill (CRM-17-06 / CRM-17-08)
        </h4>
      </div>

      {bookings.length === 0 ? (
        <p className="text-slate-500">Add a booking item above to track vendor net costs, payout tranches, and Zoho PO/Bills.</p>
      ) : (
        <>
          <div className="space-y-2">
            {bookings.map((b) => {
              const bid = String(b.id);
              const itemPayouts = payouts.filter((p) => String(p.booking_id) === bid);
              return (
                <div key={bid} className="rounded-lg border border-slate-200 bg-white p-3 space-y-2 dark:border-white/10 dark:bg-black/20">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-bold">{String(b.client_facing_title || "Arrangement")}</p>
                      <p className="text-[11px] text-slate-500">
                        Net: ₹{Number(b.inr_equivalent ?? b.contracted_net_cost ?? 0).toLocaleString("en-IN")} • Paid: ₹
                        {Number(b.total_paid_inr ?? 0).toLocaleString("en-IN")} • Payable: ₹
                        {Number(b.balance_payable_inr ?? 0).toLocaleString("en-IN")} ({String(b.settlement_status || "Unpaid")})
                      </p>
                      <p className="font-mono text-[10px] text-slate-500">
                        PO: {String(b.zoho_po_number || "—")} • Bill: {String(b.zoho_bill_number || "—")}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={String(b.vendor_id || "")}
                        onChange={async (e) => {
                          await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/payouts`, {
                            method: "POST",
                            headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
                            body: JSON.stringify({
                              action: "update_booking_cost",
                              bookingId: bid,
                              vendorId: e.target.value || null,
                              contractedNetCost: Number(b.contracted_net_cost ?? 0),
                            }),
                          });
                          loadData();
                        }}
                        className="rounded border border-slate-300 px-2 py-1 text-[11px] dark:border-white/15 dark:bg-slate-900"
                      >
                        <option value="">Link Vendor...</option>
                        {vendors.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.vendor_name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleZohoVendorDoc(bid, "issue_po")}
                        className="rounded bg-[#1E3A5F] px-2 py-1 text-[10px] font-bold text-white"
                      >
                        Issue PO
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleZohoVendorDoc(bid, "create_bill")}
                        className="rounded bg-amber-500 px-2 py-1 text-[10px] font-bold text-slate-900"
                      >
                        Create Bill (BI)
                      </button>
                    </div>
                  </div>

                  {itemPayouts.length > 0 && (
                    <div className="space-y-1 border-t border-slate-100 pt-2 dark:border-white/10">
                      {itemPayouts.map((p) => (
                        <div key={String(p.id)} className="flex items-center justify-between text-[11px]">
                          <span>
                            {String(p.tranche_label)} — ₹{Number(p.amount_inr ?? 0).toLocaleString("en-IN")} (Due{" "}
                            {String(p.due_date)}) {p.utr_reference ? `• UTR: ${String(p.utr_reference)}` : ""}
                          </span>
                          {p.payout_status === "Paid" ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                              Paid
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleMarkPaid(String(p.id), bid)}
                              className="rounded border border-emerald-600 px-2 py-0.5 text-[10px] font-bold text-emerald-700 hover:bg-emerald-50"
                            >
                              Mark Paid
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <form onSubmit={handleAddTranche} className="grid grid-cols-2 gap-2 sm:grid-cols-5 pt-2 border-t border-slate-200 dark:border-white/10">
            <select
              value={selectedBookingId}
              onChange={(e) => setSelectedBookingId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-white/15 dark:bg-slate-900"
            >
              {bookings.map((b) => (
                <option key={String(b.id)} value={String(b.id)}>
                  {String(b.client_facing_title)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={trancheLabel}
              onChange={(e) => setTrancheLabel(e.target.value)}
              placeholder="Tranche label"
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-white/15 dark:bg-slate-900"
            />
            <input
              type="number"
              value={amountInr}
              onChange={(e) => setAmountInr(e.target.value)}
              placeholder="Amount ₹"
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-white/15 dark:bg-slate-900"
            />
            <input
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs dark:border-white/15 dark:bg-slate-900"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#F36523] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#d95317] disabled:opacity-50"
            >
              + Add Tranche
            </button>
          </form>

          <input
            type="text"
            value={billOverride}
            onChange={(e) => setBillOverride(e.target.value)}
            placeholder="Optional formal vendor GST Bill # override (leave blank to auto-derive BI-XXXXX from PO-XXXXX)"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] dark:border-white/15 dark:bg-slate-900"
          />
        </>
      )}
    </div>
  );
}
