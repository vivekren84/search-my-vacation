"use client";

import { useEffect, useMemo, useState } from "react";
import type { NewsletterSubscriberItem } from "@/app/api/portal/crm/newsletter/route";
import { isExcludedInternalNewsletterEmail } from "@/lib/portal/newsletter-exclusions";

interface NewsletterSubscribersModalProps {
  isOpen: boolean;
  callerEmail: string;
  onClose: () => void;
}

const PAGE_SIZE_OPTIONS = [50, 95, 100] as const;
const BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function copyTextWithFallback(text: string): Promise<void> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
  }
  return legacyCopy(text);
}

function legacyCopy(text: string): Promise<void> {
  return new Promise((resolve, reject) => {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (ok) resolve();
      else reject(new Error("Copy failed"));
    } catch (err) {
      reject(err);
    }
  });
}

export function NewsletterSubscribersModal({
  isOpen,
  callerEmail,
  onClose,
}: NewsletterSubscribersModalProps) {
  const [subscribers, setSubscribers] = useState<NewsletterSubscriberItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState<number>(95);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);
    setCopyToast(null);
    setCurrentPage(1);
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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return subscribers.filter((s) => {
      if (isExcludedInternalNewsletterEmail(s.email)) return false;
      if (!q) return true;
      return (
        s.email.toLowerCase().includes(q) ||
        s.fullName.toLowerCase().includes(q) ||
        (s.customerCode || "").toLowerCase().includes(q)
      );
    });
  }, [subscribers, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * pageSize;
  const pagedSubscribers = useMemo(
    () => filtered.slice(startIndex, startIndex + pageSize),
    [filtered, startIndex, pageSize]
  );

  const currentPageEmails = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const row of pagedSubscribers) {
      const clean = (row.email || "").trim().toLowerCase();
      if (!clean || !BASIC_EMAIL_REGEX.test(clean) || isExcludedInternalNewsletterEmail(clean)) {
        continue;
      }
      if (!seen.has(clean)) {
        seen.add(clean);
        list.push(clean);
      }
    }
    return list;
  }, [pagedSubscribers]);

  async function handleCopyPageEmails() {
    if (currentPageEmails.length === 0) return;
    const payload = currentPageEmails.join(", ");
    try {
      await copyTextWithFallback(payload);
      setCopyToast(
        `Copied ${currentPageEmails.length} emails (Page ${safePage}) — paste into BCC only. Keep To as an internal @searchmyvacation.com address.`
      );
    } catch {
      setError("Could not copy emails to clipboard. Please try Export CSV.");
    }
  }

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

  const rangeStart = filtered.length === 0 ? 0 : startIndex + 1;
  const rangeEnd = Math.min(startIndex + pageSize, filtered.length);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#e4d2b5] bg-white shadow-2xl dark:border-white/15 dark:bg-[#161412]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#1E1A17] px-6 py-4 text-white">
          <div>
            <h2 className="text-lg font-bold">Newsletter &amp; Seasonal Subscribers (ACCT-06)</h2>
            <p className="text-xs text-white/70">
              Non-DND CRM &amp; Website Opt-In contacts ready for Resend / Zoho Mail seasonal dispatches.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyPageEmails}
              disabled={currentPageEmails.length === 0}
              className="rounded-lg bg-[#F36523] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#d95418] disabled:opacity-50"
            >
              Copy Emails ({currentPageEmails.length})
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="rounded-lg bg-[#F5951C] px-3 py-1.5 text-xs font-bold text-[#1F1A17] hover:bg-[#e08515]"
            >
              Export CSV ({filtered.length})
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
            >
              Close
            </button>
          </div>
        </div>

        <div className="space-y-2 border-b border-[#e4d2b5] bg-[#FAF7F1] px-6 py-3 dark:border-white/10 dark:bg-[#1E1A17]/60">
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCurrentPage(1);
                setCopyToast(null);
              }}
              placeholder="Search by name, email, or CUST-XXXXX..."
              className="min-w-[220px] flex-1 rounded-lg border border-[#2A211C]/20 bg-white px-3 py-1.5 text-xs text-[#2A211C] dark:border-white/15 dark:bg-[#0E0D0C] dark:text-white"
            />
            <div className="flex items-center gap-1.5 text-xs text-[#2A211C] dark:text-white/80">
              <span className="font-semibold">Per page:</span>
              {PAGE_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  onClick={() => {
                    setPageSize(size);
                    setCurrentPage(1);
                    setCopyToast(null);
                  }}
                  className={`rounded-md px-2 py-1 text-xs font-bold transition ${
                    pageSize === size
                      ? "bg-[#F36523] text-white"
                      : "border border-[#2A211C]/20 bg-white text-[#2A211C] hover:border-[#F5951C] dark:border-white/15 dark:bg-[#0E0D0C] dark:text-white/80"
                  }`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>

          {copyToast && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-300">
              {copyToast}
            </div>
          )}

          {filtered.length > pageSize && (
            <p className="text-[11px] text-[#5B3712] dark:text-amber-300/90">
              Multiple batches detected: wait between batches before sending the next page, as Zoho Mail Free applies dynamic hourly caps (50–500 external recipients/hour).
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2 text-xs text-red-700">
              {error}
            </div>
          )}
          {loading ? (
            <div className="py-10 text-center text-sm text-[#2A211C]/60 dark:text-white/60">Loading subscribers...</div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#2A211C]/60 dark:text-white/60">No opted-in subscribers match your filter.</div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#e4d2b5] text-[11px] uppercase text-[#5B3712] dark:border-white/10 dark:text-white/60">
                <tr>
                  <th className="py-2 pr-3">Traveller</th>
                  <th className="py-2 pr-3">Email</th>
                  <th className="py-2 pr-3">Mobile</th>
                  <th className="py-2 pr-3">Stay Tier</th>
                  <th className="py-2">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4d2b5]/50 dark:divide-white/10">
                {pagedSubscribers.map((s) => (
                  <tr key={s.email}>
                    <td className="py-2 pr-3 font-semibold text-[#2A211C] dark:text-white">
                      {s.fullName}
                      {s.customerCode && (
                        <span className="ml-1.5 font-mono text-[10px] text-[#5B3712]/70 dark:text-white/50">{s.customerCode}</span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-[#2A211C]/85 dark:text-white/80">{s.email}</td>
                    <td className="py-2 pr-3 font-mono text-[#2A211C]/70 dark:text-white/60">{s.mobileE164 || "—"}</td>
                    <td className="py-2 pr-3 text-[#2A211C]/70 dark:text-white/75">{s.stayCategory || "—"}</td>
                    <td className="py-2">
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                        {s.source}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {!loading && filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e4d2b5] bg-[#FAF7F1] px-6 py-3 text-xs text-[#2A211C] dark:border-white/10 dark:bg-[#1E1A17] dark:text-white/80">
            <span>
              Showing {rangeStart}–{rangeEnd} of {filtered.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => {
                  setCurrentPage((p) => Math.max(1, p - 1));
                  setCopyToast(null);
                }}
                className="rounded-lg border border-[#2A211C]/20 bg-white px-3 py-1 font-semibold hover:border-[#F5951C] disabled:opacity-40 dark:border-white/15 dark:bg-[#0E0D0C]"
              >
                Previous
              </button>
              <span className="font-semibold">
                Page {safePage} of {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => {
                  setCurrentPage((p) => Math.min(totalPages, p + 1));
                  setCopyToast(null);
                }}
                className="rounded-lg border border-[#2A211C]/20 bg-white px-3 py-1 font-semibold hover:border-[#F5951C] disabled:opacity-40 dark:border-white/15 dark:bg-[#0E0D0C]"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
