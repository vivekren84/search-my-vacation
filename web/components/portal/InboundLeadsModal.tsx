"use client";

import { useCallback, useEffect, useState } from "react";
import type { InboundEnquiryRecord } from "@/lib/portal/inbound-enquiries";

interface InboundLeadsModalProps {
  isOpen: boolean;
  callerEmail: string;
  onClose: () => void;
  onCountChange?: (unassignedCount: number) => void;
  onConvertLead: (lead: InboundEnquiryRecord) => void;
}

const SOURCE_LABELS: Record<string, string> = {
  journey_passport: "Journey Passport",
  raahi_explorer: "Raahi Explorer",
  raahi_trip_pass: "Raahi Trip Pass",
  contact_enquiry: "Contact Enquiry",
};

export function InboundLeadsModal({
  isOpen,
  callerEmail,
  onClose,
  onCountChange,
  onConvertLead,
}: InboundLeadsModalProps) {
  const [leads, setLeads] = useState<InboundEnquiryRecord[]>([]);
  const [callerUserId, setCallerUserId] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"open" | "Unassigned" | "Claimed" | "Converted" | "Archived">("open");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/portal/crm/inbound-leads?status=${encodeURIComponent(statusFilter)}`, {
        cache: "no-store",
        headers: { "x-staff-email": callerEmail },
      });
      const data = await res.json();
      if (data.ok) {
        setLeads(data.leads || []);
        if (typeof data.callerUserId === "string") setCallerUserId(data.callerUserId);
        if (typeof data.unassignedCount === "number" && statusFilter === "open") {
          onCountChange?.(data.unassignedCount);
        }
      } else {
        setError(data.message || "Unable to load inbound leads.");
      }
    } catch {
      setError("Network error loading inbound leads.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, onCountChange]);

  useEffect(() => {
    if (isOpen) {
      loadLeads();
    }
  }, [isOpen, loadLeads]);

  async function handleAction(id: string, action: "claim" | "unclaim" | "archive") {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch(`/api/portal/crm/inbound-leads/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || "Action failed.");
        return;
      }
      await loadLeads();
    } catch {
      setError("Network error updating lead.");
    } finally {
      setBusyId(null);
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F263A] px-6 py-4 text-white dark:border-slate-700">
          <div>
            <h2 className="text-lg font-bold tracking-tight">Unassigned Inbound Leads Queue</h2>
            <p className="text-xs text-slate-300">
              Public Journey Passport &amp; Raahi submissions ready to claim and convert into DDSMV-YY-XXX journeys.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
          >
            Close
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-700 dark:bg-slate-800/50">
          <div className="flex flex-wrap gap-1.5">
            {(["open", "Unassigned", "Claimed", "Converted", "Archived"] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setStatusFilter(tab)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  statusFilter === tab
                    ? "bg-[#F36523] text-white"
                    : "bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                {tab === "open" ? "Open Queue" : tab}
              </button>
            ))}
          </div>
          <button
            onClick={loadLeads}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
          >
            Refresh
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading inbound leads...</div>
          ) : leads.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-12 text-center text-sm text-slate-500 dark:border-slate-700">
              No inbound leads in this view.
            </div>
          ) : (
            leads.map((lead) => {
              const isUnassigned = lead.status === "Unassigned";
              const isClaimedByMe = lead.claimed_by_user_id === callerUserId;
              return (
                <div
                  key={lead.id}
                  className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center dark:border-slate-700 dark:bg-slate-800/70"
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                        {SOURCE_LABELS[lead.source] || lead.source}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          isUnassigned
                            ? "bg-rose-100 text-rose-700"
                            : lead.status === "Converted"
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-sky-100 text-sky-700"
                        }`}
                      >
                        {lead.status}
                      </span>
                      {lead.source_ref_id && (
                        <span className="font-mono text-[11px] text-slate-500">{lead.source_ref_id}</span>
                      )}
                      {lead.claimed_by_name && (
                        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          Claimed by {lead.claimed_by_name}
                        </span>
                      )}
                    </div>

                    <div className="text-sm font-bold text-slate-900 dark:text-white">
                      {lead.traveller_name}{" "}
                      <span className="font-normal text-slate-500">
                        {lead.mobile_e164 ? `• ${lead.mobile_e164}` : ""}
                        {lead.email ? ` • ${lead.email}` : ""}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                      <span>
                        <strong>Destination:</strong> {lead.destination_summary}
                      </span>
                      {lead.travel_month && (
                        <span>
                          <strong>Month:</strong> {lead.travel_month}
                        </span>
                      )}
                      {lead.stay_category && (
                        <span>
                          <strong>Stay:</strong> {lead.stay_category}
                        </span>
                      )}
                      <span>
                        <strong>Pax:</strong> {lead.adults_count}A + {lead.children_count}C
                      </span>
                    </div>

                    {Array.isArray(lead.mood_signals) && lead.mood_signals.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {lead.mood_signals.map((m) => (
                          <span
                            key={m}
                            className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                          >
                            {m}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {isUnassigned && (
                      <button
                        disabled={busyId === lead.id}
                        onClick={() => handleAction(lead.id, "claim")}
                        className="rounded-lg border border-sky-600 px-3 py-1.5 text-xs font-bold text-sky-700 hover:bg-sky-50 disabled:opacity-50 dark:text-sky-300"
                      >
                        Claim Lead
                      </button>
                    )}
                    {lead.status === "Claimed" && isClaimedByMe && (
                      <button
                        disabled={busyId === lead.id}
                        onClick={() => handleAction(lead.id, "unclaim")}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300"
                      >
                        Release
                      </button>
                    )}
                    {(lead.status === "Unassigned" || lead.status === "Claimed") && (
                      <button
                        disabled={busyId === lead.id}
                        onClick={() => onConvertLead(lead)}
                        className="rounded-lg bg-[#F36523] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#d95317] disabled:opacity-50"
                      >
                        Convert to Journey
                      </button>
                    )}
                    {lead.status !== "Archived" && lead.status !== "Converted" && (
                      <button
                        disabled={busyId === lead.id}
                        onClick={() => handleAction(lead.id, "archive")}
                        className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-700"
                      >
                        Archive
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
