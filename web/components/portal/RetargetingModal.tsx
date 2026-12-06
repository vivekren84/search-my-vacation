"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { buildWhatsAppRetargetingUrl } from "@/lib/staff-portal/retargeting/service";
import type {
  RetargetingCandidate,
  RetargetingOutreachStatus,
  RetargetingReason,
} from "@/lib/staff-portal/retargeting/types";

interface RetargetingModalProps {
  isOpen: boolean;
  onClose: () => void;
  advisorName?: string;
}

export function RetargetingModal({
  isOpen,
  onClose,
  advisorName = "Advisor Desk",
}: RetargetingModalProps) {
  const [candidates, setCandidates] = useState<RetargetingCandidate[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [reasonFilter, setReasonFilter] = useState<"all" | RetargetingReason>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | RetargetingOutreachStatus>("all");
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});

  const loadCandidates = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/portal/crm/retargeting", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && Array.isArray(data.candidates)) {
        setCandidates(data.candidates);
        const draft: Record<string, string> = {};
        for (const item of data.candidates as RetargetingCandidate[]) {
          draft[item.clientKey] = item.notes || "";
        }
        setNotesDraft(draft);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      void loadCandidates();
    }
  }, [isOpen, loadCandidates]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return candidates.filter((c) => {
      if (reasonFilter !== "all" && c.retargetingReason !== reasonFilter) return false;
      if (statusFilter !== "all" && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.customerName.toLowerCase().includes(q) ||
        c.lastDestination.toLowerCase().includes(q) ||
        (c.mobileE164 || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.dealReferenceId || "").toLowerCase().includes(q)
      );
    });
  }, [candidates, reasonFilter, statusFilter, searchQuery]);

  async function handleCopy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(label);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handleUpdateOutreach(
    candidate: RetargetingCandidate,
    status: RetargetingOutreachStatus,
    channel?: "whatsapp" | "email"
  ) {
    setSavingKey(candidate.clientKey);
    try {
      const res = await fetch("/api/portal/crm/retargeting", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientKey: candidate.clientKey,
          customerName: candidate.customerName,
          mobileE164: candidate.mobileE164,
          email: candidate.email,
          segmentTag: candidate.segmentTag,
          retargetingReason: candidate.retargetingReason,
          status,
          lastOutreachChannel: channel ?? candidate.lastOutreachChannel,
          lastOutreachBy: advisorName,
          notes: notesDraft[candidate.clientKey] ?? candidate.notes,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        await loadCandidates();
      }
    } finally {
      setSavingKey(null);
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl dark:border-white/15 dark:bg-[#141210] dark:text-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-white/10">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-600 dark:text-amber-400">
              CRM-RET-01 · Proactive Growth Desk
            </p>
            <h2 className="text-xl font-bold">Suggested Clients to Retarget</h2>
            <p className="text-xs text-slate-500 dark:text-white/60">
              Dormancy (9–14m), trip anniversaries, seasonal matches, and 45d+ unconverted enquiries. DND/unsubscribed clients are excluded automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-slate-300 px-3 py-1.5 text-xs font-bold hover:bg-slate-100 dark:border-white/20 dark:hover:bg-white/10"
          >
            ✕ Close
          </button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-white/10 dark:bg-white/5">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, destination, mobile, email, or Deal ID..."
            className="min-w-[220px] flex-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-black/40"
          />
          <select
            value={reasonFilter}
            onChange={(e) => setReasonFilter(e.target.value as "all" | RetargetingReason)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-black/40"
          >
            <option value="all">All Trigger Reasons</option>
            <option value="dormancy_9_14m">9–14m Dormancy</option>
            <option value="anniversary_milestone">1-Year Anniversary</option>
            <option value="seasonal_match">Seasonal Match</option>
            <option value="unconverted_45d">Unconverted 45d+</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | RetargetingOutreachStatus)
            }
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-black/40"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="contacted">Contacted</option>
            <option value="snoozed_30d">Snoozed 30d</option>
          </select>
          <span className="text-xs font-semibold text-slate-500 dark:text-white/60">
            {filtered.length} client{filtered.length === 1 ? "" : "s"}
          </span>
        </div>

        {/* Candidate List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {isLoading ? (
            <p className="text-sm text-slate-500">Scanning CRM trips & enquiries…</p>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-white/15 dark:text-white/60">
              No retargeting candidates match the current filters right now.
            </div>
          ) : (
            filtered.map((c) => {
              const whatsappHref = c.mobileE164
                ? buildWhatsAppRetargetingUrl(c.mobileE164, c.customerName, c.lastDestination)
                : null;
              const emailSubject = `Thinking of your next getaway — ${c.lastDestination}`;
              const emailBody = `Hi ${c.customerName},\n\nWarm greetings from Search My Vacation! Thinking back to your ${c.lastDestination} plans (${c.lastTravelWindow}), we wanted to share a few fresh seasonal ideas for your next trip.\n\nWarm regards,\nSearch My Vacation`;
              const mailtoHref = c.email
                ? `mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`
                : null;

              return (
                <div
                  key={c.clientKey}
                  className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-white/5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold">{c.customerName}</h3>
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          {c.segmentTag}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-white/10 dark:text-white/80">
                          {c.retargetingReasonLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-600 dark:text-white/70">
                        Last Context: <strong>{c.lastDestination}</strong> ({c.lastTravelWindow})
                        {c.dealReferenceId ? ` · Ref: ${c.dealReferenceId}` : ""}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={c.status}
                        disabled={savingKey === c.clientKey}
                        onChange={(e) =>
                          void handleUpdateOutreach(
                            c,
                            e.target.value as RetargetingOutreachStatus
                          )
                        }
                        className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold dark:border-white/20 dark:bg-black/40"
                      >
                        <option value="pending">Pending</option>
                        <option value="contacted">Contacted</option>
                        <option value="snoozed_30d">Snoozed 30d</option>
                        <option value="do_not_contact">Do Not Contact</option>
                      </select>
                    </div>
                  </div>

                  {/* Contact Actions: E.164 Mobile & Email */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    {c.mobileE164 ? (
                      <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-white/10 dark:bg-black/30">
                        <span className="font-mono font-semibold">{c.mobileE164}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`mob-${c.clientKey}`, c.mobileE164!)}
                          className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold hover:bg-slate-300 dark:bg-white/15"
                        >
                          {copiedField === `mob-${c.clientKey}` ? "Copied" : "Copy"}
                        </button>
                        {whatsappHref && (
                          <a
                            href={whatsappHref}
                            target="_blank"
                            rel="noreferrer"
                            onClick={() =>
                              void handleUpdateOutreach(c, "contacted", "whatsapp")
                            }
                            className="rounded bg-emerald-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-emerald-700"
                          >
                            Open WhatsApp
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">No mobile on file</span>
                    )}

                    {c.email ? (
                      <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-white/10 dark:bg-black/30">
                        <span className="font-medium">{c.email}</span>
                        <button
                          type="button"
                          onClick={() => void handleCopy(`email-${c.clientKey}`, c.email!)}
                          className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold hover:bg-slate-300 dark:bg-white/15"
                        >
                          {copiedField === `email-${c.clientKey}` ? "Copied" : "Copy"}
                        </button>
                        {mailtoHref && (
                          <a
                            href={mailtoHref}
                            onClick={() => void handleUpdateOutreach(c, "contacted", "email")}
                            className="rounded bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-sky-700"
                          >
                            Send Seasonal Note
                          </a>
                        )}
                      </div>
                    ) : (
                      <span className="text-slate-400">No email on file</span>
                    )}
                  </div>

                  {/* Shared Team Notes */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={notesDraft[c.clientKey] ?? ""}
                      onChange={(e) =>
                        setNotesDraft((prev) => ({
                          ...prev,
                          [c.clientKey]: e.target.value,
                        }))
                      }
                      placeholder="Add shared outreach notes (visible to team)..."
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs dark:border-white/10 dark:bg-black/30"
                    />
                    <button
                      type="button"
                      disabled={savingKey === c.clientKey}
                      onClick={() => void handleUpdateOutreach(c, c.status)}
                      className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-slate-800 dark:bg-amber-500 dark:text-slate-950"
                    >
                      {savingKey === c.clientKey ? "Saving…" : "Save Note"}
                    </button>
                  </div>

                  {c.lastOutreachBy && c.lastOutreachAt && (
                    <p className="mt-2 text-[11px] text-slate-400">
                      Last updated by {c.lastOutreachBy}
                      {c.lastOutreachChannel ? ` via ${c.lastOutreachChannel}` : ""} on{" "}
                      {new Date(c.lastOutreachAt).toLocaleDateString("en-IN")}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
