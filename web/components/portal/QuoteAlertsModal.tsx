"use client";

import React, { useCallback, useEffect, useState } from "react";

interface QuoteAlertItem {
  alertKey: string;
  kind: "quote_45d" | "zero_cost" | "prob_unset";
  tripId: string;
  dealReferenceId: string;
  customerName: string;
  destination: string;
  targetDateIso: string | null;
  isTentativeMonth: boolean;
  quotePrice: number;
  actualCost: number;
  bookingProbability: number;
  leadOwnerName: string;
}

interface QuoteAlertsModalProps {
  callerEmail?: string;
  onOpenTrip: (tripId: string) => void;
  onTripUpdated: () => void;
}

const PROB_OPTIONS = [20, 40, 60, 80, 100] as const;

export function QuoteAlertsModal({
  callerEmail,
  onOpenTrip,
  onTripUpdated,
}: QuoteAlertsModalProps) {
  const [alerts, setAlerts] = useState<QuoteAlertItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [confirmStep, setConfirmStep] = useState<"idle" | "ask_booked" | "warn_not_booked">("idle");

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/portal/crm/trips/quote-alerts", {
        cache: "no-store",
        headers: callerEmail ? { "x-smv-caller-email": callerEmail } : undefined,
      });
      if (!res.ok) return;
      const data = (await res.json()) as { ok?: boolean; alerts?: QuoteAlertItem[] };
      if (data.ok && Array.isArray(data.alerts)) {
        setAlerts(data.alerts);
        setIdx(0);
        setConfirmStep("idle");
        if (data.alerts.length > 0) setDismissed(false);
      }
    } catch {
      // ignore transient errors
    }
  }, [callerEmail]);

  useEffect(() => {
    void fetchAlerts();
    const timer = setInterval(() => void fetchAlerts(), 4 * 60 * 1000);
    const onVis = () => {
      if (document.visibilityState === "visible") void fetchAlerts();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fetchAlerts]);

  if (dismissed || alerts.length === 0) return null;

  const current = alerts[Math.min(idx, alerts.length - 1)];
  if (!current) return null;

  async function runAction(payload: Record<string, unknown>, refreshTrips = false) {
    setBusy(true);
    try {
      const res = await fetch("/api/portal/crm/trips/quote-alerts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(callerEmail ? { "x-smv-caller-email": callerEmail } : {}),
        },
        body: JSON.stringify({ tripId: current.tripId, ...payload }),
      });
      if (res.ok) {
        setAlerts((prev) => prev.filter((a) => a.alertKey !== current.alertKey));
        setIdx(0);
        setConfirmStep("idle");
        if (refreshTrips) onTripUpdated();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quote Follow-Up & Pipeline Alert"
      className="fixed inset-0 z-[82] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#e4d2b5] bg-[#FFFDFC] p-5 text-[#2A211C] shadow-2xl dark:border-white/15 dark:bg-[#161412] dark:text-[#F5EFEA]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center rounded-full bg-[#F5951C]/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#B45309] dark:text-[#F5951C]">
              {current.kind === "quote_45d"
                ? "45-Day Quote Alert"
                : current.kind === "zero_cost"
                  ? "Daily Missing Cost/Quote"
                  : "One-Time Probability Check"}{" "}
              · {Math.min(idx + 1, alerts.length)} of {alerts.length}
            </span>
            <h2 className="mt-2 font-serif text-xl font-bold">
              {current.kind === "quote_45d"
                ? "Check booking probability & status"
                : current.kind === "zero_cost"
                  ? "Quote / Cost is ₹0 in Curation & Quotes"
                  : "Set booking probability % for this quote"}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-lg px-2 py-1 text-xs font-semibold text-[#2A211C]/60 hover:bg-[#FAF7F1] dark:text-white/60 dark:hover:bg-white/10"
            aria-label="Minimize alert"
          >
            ✕
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-3.5 text-xs dark:border-white/10 dark:bg-[#0E0D0C]">
          <p className="font-bold text-sm">
            {current.dealReferenceId} · {current.customerName}
          </p>
          <p className="mt-1 text-[#2A211C]/75 dark:text-white/75">
            {current.destination}
            {current.targetDateIso
              ? ` • ${current.isTentativeMonth ? "Tentative Month Start" : "Travel Start"}: ${current.targetDateIso}`
              : ""}
          </p>
          <p className="mt-1 text-[#2A211C]/70 dark:text-white/65">
            Owner: <strong>{current.leadOwnerName}</strong> • Prob:{" "}
            <strong>{current.bookingProbability}%</strong> • Quote:{" "}
            <strong>₹{current.quotePrice.toLocaleString("en-IN")}</strong> • Cost:{" "}
            <strong>₹{current.actualCost.toLocaleString("en-IN")}</strong>
          </p>
        </div>

        {current.kind === "quote_45d" && confirmStep === "idle" && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setDismissed(true);
                onOpenTrip(current.tripId);
              }}
              className="rounded-lg border border-[#e4d2b5] px-3 py-2 text-xs font-semibold hover:bg-[#FAF7F1] dark:border-white/15 dark:hover:bg-white/10"
            >
              Open Trip
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: "snooze_45d" })}
                className="rounded-lg border border-[#F5951C]/50 bg-[#F5951C]/15 px-3 py-2 text-xs font-bold text-[#B45309] dark:text-[#F5951C]"
              >
                Snooze 1 Day
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmStep("ask_booked")}
                className="rounded-lg bg-[#F36523] px-4 py-2 text-xs font-bold text-white"
              >
                Done
              </button>
            </div>
          </div>
        )}

        {current.kind === "quote_45d" && confirmStep === "ask_booked" && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#F5951C]/40 bg-[#F5951C]/10 p-3.5 text-xs">
            <p className="font-bold">Is this trip booked / confirmed?</p>
            <p className="text-[#2A211C]/75 dark:text-white/75">
              Confirming Yes will move this card to <strong>3. Confirmed &amp; Booked</strong> (100% probability) and clear the alert for everyone.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: "done_45d", confirmedBooking: true }, true)}
                className="rounded-lg bg-emerald-600 px-3.5 py-2 font-bold text-white"
              >
                Yes, Booked / Confirmed
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmStep("warn_not_booked")}
                className="rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 font-bold dark:border-white/15 dark:bg-[#161412]"
              >
                No, Not Confirmed
              </button>
            </div>
          </div>
        )}

        {current.kind === "quote_45d" && confirmStep === "warn_not_booked" && (
          <div className="mt-4 space-y-3 rounded-xl border border-rose-500/40 bg-rose-500/10 p-3.5 text-xs">
            <p className="font-bold text-rose-700 dark:text-rose-300">
              Do not click Done if the trip is not confirmed yet.
            </p>
            <p className="text-[#2A211C]/80 dark:text-white/80">
              Please <strong>Snooze for 1 day</strong> to follow up tomorrow, or <strong>Mark as Lost</strong> if the trip did not materialize.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: "snooze_45d" })}
                className="rounded-lg bg-[#F5951C] px-3.5 py-2 font-bold text-[#231F1D]"
              >
                Snooze 1 Day
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: "mark_lost" }, true)}
                className="rounded-lg bg-rose-600 px-3.5 py-2 font-bold text-white"
              >
                Mark as Lost
              </button>
            </div>
          </div>
        )}

        {current.kind === "zero_cost" && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void runAction({ action: "snooze_zero_cost" })}
              className="rounded-lg border border-[#F5951C]/50 bg-[#F5951C]/15 px-3 py-2 text-xs font-bold text-[#B45309] dark:text-[#F5951C]"
            >
              Snooze 1 Day
            </button>
            <button
              type="button"
              onClick={() => {
                setDismissed(true);
                onOpenTrip(current.tripId);
              }}
              className="rounded-lg bg-[#F36523] px-4 py-2 text-xs font-bold text-white"
            >
              Open Trip &amp; Add Quote/Cost
            </button>
          </div>
        )}

        {current.kind === "prob_unset" && (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap gap-2">
              {PROB_OPTIONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={busy}
                  onClick={() => void runAction({ action: "set_probability", bookingProbability: p }, true)}
                  className="rounded-lg border border-[#F36523]/40 bg-[#F36523]/10 px-3 py-1.5 text-xs font-bold text-[#F36523] hover:bg-[#F36523] hover:text-white"
                >
                  {p}%
                </button>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runAction({ action: "ack_prob_unset" })}
                className="text-xs font-semibold text-[#2A211C]/70 hover:underline dark:text-white/70"
              >
                Dismiss 1-Time Alert
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
