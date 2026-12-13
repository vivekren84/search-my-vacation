"use client";

import { useEffect, useState } from "react";
import type { NewsletterSubscriberItem } from "@/app/api/portal/crm/newsletter/route";

interface NewsletterSubscribersModalProps {
  isOpen: boolean;
  callerEmail: string;
  onClose: () => void;
}

export function NewsletterSubscribersModal({
  isOpen,
  callerEmail,
  onClose,
}: NewsletterSubscribersModalProps) {
  const [subscribers, setSubscribers] = useState<NewsletterSubscriberItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);
    fetch("/api/portal/crm/newsletter", {
      headers: { "x-staff-email": callerEmail },
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setSubscribers(d.subscribers || []);
        else setError(d.message || "Unable to load subscribers.");
      })
      .catch(() => setError("Network error loading subscribers."))
      .finally(() => setLoading(false));
  }, [isOpen, callerEmail]);

  async function handleExportCsv() {
    const res = await fetch("/api/portal/crm/newsletter?format=csv", {
      headers: { "x-staff-email": callerEmail },
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smv-newsletter-subscribers-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!isOpen) return null;

  const filtered = subscribers.filter((s) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      s.email.toLowerCase().includes(q) ||
      s.fullName.toLowerCase().includes(q) ||
      (s.customerCode || "").toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F263A] px-6 py-4 text-white dark:border-slate-700">
          <div>
            <h2 className="text-lg font-bold">Newsletter &amp; Seasonal Subscribers (ACCT-06)</h2>
            <p className="text-xs text-slate-300">
              Verified opted-in &amp; non-DND contacts ready for Resend / Zoho Mail seasonal dispatches.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExportCsv}
              className="rounded-lg bg-[#F5951C] px-3 py-1.5 text-xs font-bold text-[#0F172A] hover:bg-[#e08515]"
            >
              Export CSV ({filtered.length})
            </button>
            <button
              onClick={onClose}
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
            >
              Close
            </button>
          </div>
        </div>

        <div className="border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-700 dark:bg-slate-800/50">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or CUST-XXXXX..."
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white"
          />
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading subscribers...</div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">No opted-in subscribers match your filter.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-slate-700">
                <tr>
                  <th className="py-2 pr-3">Traveller</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Mobile</th>
                  <th className="py-2 pr-3">Stay Tier</th>
                  <th className="py-2">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((s) => (
                  <tr key={s.email}>
                    <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-white">
                      {s.fullName}
                      {s.customerCode && (
                        <span className="ml-1.5 font-mono text-[10px] text-slate-500">{s.customerCode}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-slate-700 dark:text-slate-300">{s.email}</td>
                    <td className="py-2 pr-3 font-mono text-slate-600 dark:text-slate-400">{s.mobileE164 || "—"}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">{s.stayCategory || "—"}</td>
                    <td className="py-2">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                        {s.source}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
