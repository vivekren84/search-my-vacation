"use client";

import { useCallback, useEffect, useState } from "react";
import {
  type AdvisorWhatsAppContact,
  buildPlacardWhatsAppText,
  buildWaMeUrl,
} from "@/lib/portal/advisor-whatsapp";

export interface DuePlacardReminder {
  tripId: string;
  dealReferenceId: string;
  customerName: string;
  destination: string;
  startDate: string;
  dealStage: string;
  leadOwnerName: string;
  snoozeCount: number;
  lastSnoozedBy: string | null;
}

interface PlacardReminderModalProps {
  callerEmail: string;
  callerName: string;
  callerRole: string;
  onOpenTrip: (tripId: string) => void;
  onUpdated: () => void;
}

export function PlacardReminderModal({
  callerEmail,
  callerName,
  callerRole,
  onOpenTrip,
  onUpdated,
}: PlacardReminderModalProps) {
  const [reminders, setReminders] = useState<DuePlacardReminder[]>([]);
  const [advisors, setAdvisors] = useState<AdvisorWhatsAppContact[]>([]);
  const [index, setIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchDue = useCallback(async () => {
    if (!callerEmail) return;
    try {
      const res = await fetch("/api/portal/crm/trips/placard-reminders", {
        headers: {
          "x-staff-email": callerEmail,
          "x-staff-role": callerRole,
        },
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        reminders?: DuePlacardReminder[];
        advisors?: AdvisorWhatsAppContact[];
      };
      if (data.ok && Array.isArray(data.reminders)) {
        setReminders(data.reminders);
        setIndex(0);
      }
      if (data.ok && Array.isArray(data.advisors)) {
        setAdvisors(data.advisors);
      }
    } catch {
      // Non-blocking poll
    }
  }, [callerEmail, callerRole]);

  useEffect(() => {
    void fetchDue();
    const interval = setInterval(() => void fetchDue(), 3 * 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") void fetchDue();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [fetchDue]);

  if (reminders.length === 0) return null;
  const current = reminders[Math.min(index, reminders.length - 1)];
  if (!current) return null;

  async function handleAction(action: "sent" | "snooze" | "na") {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/crm/trips/placard-reminders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-staff-email": callerEmail,
          "x-staff-name": callerName,
          "x-staff-role": callerRole,
        },
        body: JSON.stringify({ tripId: current.tripId, action }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setError(json.message || "Could not update placard status.");
        return;
      }
      setReminders((prev) => prev.filter((r) => r.tripId !== current.tripId));
      setIndex(0);
      onUpdated();
    } catch {
      setError("Network error updating placard status.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#e4d2b5] bg-white shadow-2xl dark:border-white/15 dark:bg-[#161412]">
        <div className="flex items-center justify-between border-b border-white/10 bg-[#1E1A17] px-5 py-3.5 text-white">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#F5951C]">
              Pre-Departure Readiness (T-2)
            </p>
            <h2 className="text-base font-bold">Is the placard sent?</h2>
          </div>
          {reminders.length > 1 && (
            <span className="rounded-full bg-[#F5951C]/20 px-2.5 py-0.5 text-[11px] font-bold text-[#F5951C]">
              {Math.min(index + 1, reminders.length)} of {reminders.length}
            </span>
          )}
        </div>

        <div className="space-y-4 p-5 text-xs text-[#231F1D] dark:text-[#F5EFEA]">
          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-rose-700 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-3.5 space-y-1.5 dark:border-white/10 dark:bg-[#0E0D0C]">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-[#F36523]">
                {current.dealReferenceId}
              </span>
              <button
                type="button"
                onClick={() => onOpenTrip(current.tripId)}
                className="font-bold text-[#F5951C] hover:underline"
              >
                Open Trip →
              </button>
            </div>
            <p className="text-sm font-bold">{current.customerName}</p>
            <p className="text-[#5B3712] dark:text-white/75">
              {current.destination} • Start: <strong>{current.startDate}</strong>
            </p>
            <p className="text-[11px] text-[#5B3712]/80 dark:text-white/60">
              Lead Owner: {current.leadOwnerName}
              {current.snoozeCount > 0 && current.lastSnoozedBy
                ? ` • Snoozed ${current.snoozeCount}× (last by ${current.lastSnoozedBy})`
                : ""}
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleAction("sent")}
              className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
            >
              Yes, Sent
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleAction("snooze")}
              className="flex-1 rounded-xl border border-[#F5951C] bg-[#F5951C]/15 px-4 py-2.5 font-bold text-[#5B3712] transition hover:bg-[#F5951C]/25 disabled:opacity-50 dark:text-[#F5951C]"
            >
              No — Snooze 3 hrs
            </button>
          </div>

          {advisors.length > 0 && (
            <div className="rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-3 space-y-2 dark:border-white/10 dark:bg-[#0E0D0C]">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#5B3712]/80 dark:text-white/60">
                WhatsApp Team (1-Tap per Advisor)
              </p>
              <div className="flex flex-wrap gap-1.5">
                {advisors.map((adv) => (
                  <a
                    key={adv.userId}
                    href={buildWaMeUrl(
                      adv.phoneE164,
                      buildPlacardWhatsAppText({
                        dealReferenceId: current.dealReferenceId,
                        customerName: current.customerName,
                        destination: current.destination,
                        startDate: current.startDate,
                        leadOwnerName: current.leadOwnerName,
                      })
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-600/30 bg-emerald-600/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 transition hover:bg-emerald-600/20 dark:text-emerald-300"
                  >
                    <span>💬</span>
                    <span>{adv.displayName}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleAction("na")}
              className="text-[11px] font-semibold text-[#5B3712]/80 underline hover:text-[#F36523] dark:text-white/65"
            >
              Not Required (N/A)
            </button>
            {reminders.length > 1 && (
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <button
                  type="button"
                  disabled={index <= 0}
                  onClick={() => setIndex((i) => Math.max(0, i - 1))}
                  className="rounded border border-[#e4d2b5] px-2 py-0.5 disabled:opacity-40 dark:border-white/15"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={index >= reminders.length - 1}
                  onClick={() => setIndex((i) => Math.min(reminders.length - 1, i + 1))}
                  className="rounded border border-[#e4d2b5] px-2 py-0.5 disabled:opacity-40 dark:border-white/15"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
