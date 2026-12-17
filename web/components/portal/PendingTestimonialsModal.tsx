"use client";

import { useCallback, useEffect, useState } from "react";
import { DestinationAutocomplete } from "@/components/portal/DestinationAutocomplete";

export interface TestimonialRecord {
  id: string;
  source: "google_business" | "google_form" | "manual";
  external_id?: string | null;
  author_name: string;
  author_email?: string | null;
  rating: number;
  review_text: string;
  published_text: string;
  destination_or_trip?: string | null;
  status: "pending" | "approved" | "rejected";
  reviewed_at?: string | null;
  created_at: string;
}

interface PendingTestimonialsModalProps {
  isOpen: boolean;
  callerEmail: string;
  callerRole: string;
  onClose: () => void;
  onPendingCountChange: (count: number) => void;
  onNotice?: (message: string) => void;
}

const SOURCE_LABELS: Record<
  TestimonialRecord["source"],
  { label: string; className: string }
> = {
  google_business: {
    label: "Google Review",
    className:
      "bg-blue-500/15 text-blue-600 dark:text-blue-300 border border-blue-500/30",
  },
  google_form: {
    label: "Feedback Form",
    className:
      "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30",
  },
  manual: {
    label: "Curated Entry",
    className:
      "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30",
  },
};

const PROHIBITED_TERM_REGEX = new RegExp("\\b" + "lux" + "ury\\b", "i");

export function PendingTestimonialsModal({
  isOpen,
  callerEmail,
  callerRole,
  onClose,
  onPendingCountChange,
  onNotice,
}: PendingTestimonialsModalProps) {
  const [statusTab, setStatusTab] = useState<"pending" | "approved" | "rejected">("pending");
  const [items, setItems] = useState<TestimonialRecord[]>([]);
  const [draftTexts, setDraftTexts] = useState<Record<string, string>>({});
  const [draftDestinations, setDraftDestinations] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadTestimonials = useCallback(
    async (targetStatus: "pending" | "approved" | "rejected") => {
      if (!callerEmail) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetch(
          `/api/portal/testimonials?status=${targetStatus}&callerEmail=${encodeURIComponent(
            callerEmail
          )}`,
          {
            headers: {
              "x-staff-email": callerEmail,
              "x-staff-role": callerRole,
            },
            cache: "no-store",
          }
        );
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(data.error || "Unable to load traveller reviews.");
          setItems([]);
          return;
        }
        const rows: TestimonialRecord[] = Array.isArray(data.testimonials)
          ? data.testimonials
          : [];
        setItems(rows);
        if (typeof data.pendingCount === "number") {
          onPendingCountChange(data.pendingCount);
        }
        const nextTexts: Record<string, string> = {};
        const nextDests: Record<string, string> = {};
        for (const row of rows) {
          nextTexts[row.id] = row.published_text || row.review_text || "";
          nextDests[row.id] = row.destination_or_trip || "";
        }
        setDraftTexts(nextTexts);
        setDraftDestinations(nextDests);
      } catch {
        setErrorMsg("Network error while loading traveller reviews.");
      } finally {
        setLoading(false);
      }
    },
    [callerEmail, callerRole, onPendingCountChange]
  );

  useEffect(() => {
    if (isOpen) {
      loadTestimonials(statusTab);
    }
  }, [isOpen, statusTab, loadTestimonials]);

  if (!isOpen) return null;

  async function handleSyncGoogleReviews() {
    if (syncing) return;
    setSyncing(true);
    setErrorMsg(null);
    setSyncNotice(null);
    try {
      const res = await fetch("/api/portal/testimonials", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-staff-email": callerEmail,
          "x-staff-role": callerRole,
        },
        body: JSON.stringify({ callerEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        setErrorMsg(data.error || data.message || "Google Reviews sync failed.");
        return;
      }
      if (data.status === "not_configured") {
        setSyncNotice(data.message || "Google Business Profile credentials are not configured in this environment.");
      } else {
        const scanned = typeof data.scanned === "number" ? data.scanned : 0;
        const inserted = typeof data.inserted === "number" ? data.inserted : 0;
        setSyncNotice(
          inserted > 0
            ? `Synced ${scanned} Google review(s): ${inserted} new review(s) added for approval.`
            : `Synced ${scanned} Google review(s): no new pending reviews.`
        );
      }
      await loadTestimonials(statusTab);
    } catch {
      setErrorMsg("Network error while syncing Google Reviews.");
    } finally {
      setSyncing(false);
    }
  }

  async function handleModerate(
    item: TestimonialRecord,
    decision: "approved" | "rejected"
  ) {
    const editedText = (draftTexts[item.id] ?? item.published_text ?? "").trim();
    const editedDest = (draftDestinations[item.id] ?? item.destination_or_trip ?? "").trim();

    if (decision === "approved") {
      if (!editedText) {
        setErrorMsg("Published quote text cannot be empty.");
        return;
      }
      if (
        PROHIBITED_TERM_REGEX.test(editedText) ||
        PROHIBITED_TERM_REGEX.test(editedDest)
      ) {
        setErrorMsg(
          "Please remove the prohibited brand term from the quote or destination before publishing."
        );
        return;
      }
    }

    setSubmittingId(item.id);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/portal/testimonials", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          "x-staff-email": callerEmail,
          "x-staff-role": callerRole,
        },
        body: JSON.stringify({
          id: item.id,
          status: decision,
          published_text: decision === "approved" ? editedText : undefined,
          destination_or_trip: decision === "approved" ? editedDest : undefined,
          callerEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Failed to update testimonial.");
        return;
      }

      onNotice?.(
        decision === "approved"
          ? `Approved & published review from ${item.author_name}.`
          : `Archived review from ${item.author_name}.`
      );
      await loadTestimonials(statusTab);
    } catch {
      setErrorMsg("Network error while saving moderation decision.");
    } finally {
      setSubmittingId(null);
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="w-full max-w-3xl max-h-[88vh] flex flex-col rounded-2xl border border-[#E2E8F0] dark:border-white/15 bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E8F0] dark:border-white/10 px-6 py-4 bg-[#F8FAFC] dark:bg-white/[0.03]">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-lg">⭐</span>
              <h2 className="text-base sm:text-lg font-bold tracking-tight">
                Pending Traveller Reviews
              </h2>
              <span className="rounded-full bg-[#F5951C]/20 text-[#B45309] dark:text-[#F5951C] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider">
                Super Admin Only
              </span>
            </div>
            <p className="mt-1 text-xs text-[#64748B] dark:text-white/60">
              Review incoming Google Business &amp; Feedback Form submissions. Approved quotes go live on the public website immediately.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748B] hover:text-[#0F172A] dark:text-white/50 dark:hover:text-white transition"
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        {/* Status Tabs + Sync Now */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] dark:border-white/10 px-6 py-2.5 bg-white dark:bg-[#0F172A]">
          <div className="flex items-center gap-2">
            {(["pending", "approved", "rejected"] as const).map((tab) => {
              const active = statusTab === tab;
              return (
                <button
                  key={tab}
                  onClick={() => setStatusTab(tab)}
                  className={`rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition ${
                    active
                      ? "bg-[#F5951C] text-[#0F172A]"
                      : "bg-[#F1F5F9] dark:bg-white/5 text-[#475569] dark:text-white/70 hover:bg-[#E2E8F0] dark:hover:bg-white/10"
                  }`}
                >
                  {tab === "rejected" ? "Archived" : tab}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            disabled={syncing || loading}
            onClick={handleSyncGoogleReviews}
            className="rounded-full border border-[#F36523] px-3.5 py-1 text-xs font-bold text-[#F36523] hover:bg-[#F36523] hover:text-white transition disabled:opacity-50"
          >
            {syncing ? "Syncing..." : "Sync Google Reviews"}
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {syncNotice && (
            <div role="status" className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-2.5 text-xs font-medium text-amber-800 dark:text-amber-200">
              {syncNotice}
            </div>
          )}
          {errorMsg && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-600 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-[#64748B] dark:text-white/50">
              Loading traveller reviews...
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-medium text-[#475569] dark:text-white/70">
                No {statusTab === "rejected" ? "archived" : statusTab} traveller reviews.
              </p>
              <p className="text-xs text-[#64748B] dark:text-white/50">
                New Google Reviews and Feedback Form entries appear here automatically.
              </p>
            </div>
          ) : (
            items.map((item) => {
              const badge = SOURCE_LABELS[item.source] || SOURCE_LABELS.manual;
              const isBusy = submittingId === item.id;
              const stars = "★".repeat(Math.max(1, Math.min(5, item.rating || 5)));
              const createdLabel = item.created_at
                ? new Date(item.created_at).toLocaleDateString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })
                : "";

              return (
                <div
                  key={item.id}
                  className="rounded-xl border border-[#E2E8F0] dark:border-white/10 bg-[#F8FAFC] dark:bg-white/[0.03] p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="text-sm font-bold text-[#0F172A] dark:text-white">
                        {item.author_name}
                      </span>
                      <span className="text-xs font-semibold text-[#F5951C]" aria-label={`${item.rating} stars`}>
                        {stars}
                      </span>
                    </div>
                    <span className="text-[11px] text-[#64748B] dark:text-white/50">
                      {createdLabel}
                    </span>
                  </div>

                  {item.author_email && (
                    <p className="text-[11px] text-[#64748B] dark:text-white/50">
                      Private contact: {item.author_email} (never exposed publicly)
                    </p>
                  )}

                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-white/60">
                      Published Quote (Editable before approval)
                    </label>
                    <textarea
                      rows={3}
                      value={draftTexts[item.id] ?? ""}
                      onChange={(e) =>
                        setDraftTexts((prev) => ({
                          ...prev,
                          [item.id]: e.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-[#CBD5E1] dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-sm text-[#0F172A] dark:text-white focus:border-[#F5951C] focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B] dark:text-white/60">
                      Destination / Trip Tag
                    </label>
                    <DestinationAutocomplete
                      value={draftDestinations[item.id] ?? ""}
                      onChange={(nextVal) =>
                        setDraftDestinations((prev) => ({
                          ...prev,
                          [item.id]: nextVal,
                        }))
                      }
                      placeholder="e.g., Kerala, Kashmir, Japan..."
                      className="w-full rounded-lg border border-[#CBD5E1] dark:border-white/15 bg-white dark:bg-[#09090B] px-3 py-2 text-sm text-[#0F172A] dark:text-white focus:border-[#F5951C] focus:outline-none"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {item.status !== "rejected" && (
                      <button
                        disabled={isBusy}
                        onClick={() => handleModerate(item, "rejected")}
                        className="rounded-lg border border-[#CBD5E1] dark:border-white/15 px-3.5 py-1.5 text-xs font-semibold text-[#475569] dark:text-white/75 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-300 hover:border-red-500/30 transition disabled:opacity-50"
                      >
                        {isBusy ? "Saving..." : "Reject / Archive"}
                      </button>
                    )}
                    {item.status !== "approved" && (
                      <button
                        disabled={isBusy}
                        onClick={() => handleModerate(item, "approved")}
                        className="rounded-lg bg-[#F5951C] px-4 py-1.5 text-xs font-bold text-[#0F172A] hover:bg-[#e08515] transition shadow-sm disabled:opacity-50"
                      >
                        {isBusy ? "Publishing..." : "Approve & Publish"}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[#E2E8F0] dark:border-white/10 px-6 py-3 bg-[#F8FAFC] dark:bg-white/[0.03]">
          <span className="text-[11px] text-[#64748B] dark:text-white/50">
            Approved reviews render live on the homepage &amp; Traveller Stories.
          </span>
          <button
            onClick={onClose}
            className="rounded-lg border border-[#CBD5E1] dark:border-white/15 px-4 py-1.5 text-xs font-semibold text-[#475569] dark:text-white/80 hover:bg-[#E2E8F0] dark:hover:bg-white/10 transition"
          >
            Remind Me Later
          </button>
        </div>
      </div>
    </div>
  );
}
