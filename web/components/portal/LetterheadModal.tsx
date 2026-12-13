"use client";

import { useCallback, useEffect, useState } from "react";
import type { LetterheadTemplateType } from "@/lib/portal/letterhead-templates";

interface LetterheadModalProps {
  isOpen: boolean;
  tripId: string;
  callerEmail: string;
  onClose: () => void;
  onSent?: (message: string) => void;
}

export function LetterheadModal({
  isOpen,
  tripId,
  callerEmail,
  onClose,
  onSent,
}: LetterheadModalProps) {
  const [templateType, setTemplateType] = useState<LetterheadTemplateType>("quotation");
  const [customNotes, setCustomNotes] = useState("");
  const [indicativeFlightsBand, setIndicativeFlightsBand] = useState("");
  const [html, setHtml] = useState("");
  const [whatsappText, setWhatsappText] = useState("");
  const [clientMobile, setClientMobile] = useState<string | null>(null);
  const [clientEmail, setClientEmail] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const loadPreview = useCallback(async () => {
    if (!isOpen || !tripId) return;
    setLoading(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/letterhead`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify({
          templateType,
          action: "preview",
          customNotes,
          indicativeFlightsBand,
        }),
      });
      const d = await res.json();
      if (d.ok) {
        setHtml(d.html || "");
        setWhatsappText(d.whatsappText || "");
        setClientMobile(d.clientMobile || null);
        setClientEmail(d.clientEmail || null);
      } else {
        setNotice(d.message || "Unable to render letterhead.");
      }
    } finally {
      setLoading(false);
    }
  }, [isOpen, tripId, callerEmail, templateType, customNotes, indicativeFlightsBand]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  async function handlePrintPdf() {
    const win = window.open("", "_blank", "width=850,height=1000");
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 300);
    await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/letterhead`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
      body: JSON.stringify({ templateType, action: "log_pdf", customNotes, indicativeFlightsBand }),
    }).catch(() => {});
    onSent?.(`Generated ${templateType} letterhead PDF.`);
  }

  async function handleSendEmail() {
    setSending(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/letterhead`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify({ templateType, action: "send_email", customNotes, indicativeFlightsBand }),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        setNotice(`Email dispatched to ${clientEmail || "client"} and logged.`);
        onSent?.(`Sent ${templateType} letterhead via Email.`);
      } else {
        setNotice(d.message || "Email dispatch failed.");
      }
    } finally {
      setSending(false);
    }
  }

  async function handleSendWhatsApp() {
    const digits = (clientMobile || "").replace(/\D/g, "");
    const url = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(whatsappText)}`
      : `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
    await fetch(`/api/portal/crm/trips/${encodeURIComponent(tripId)}/letterhead`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
      body: JSON.stringify({ templateType, action: "log_whatsapp", customNotes, indicativeFlightsBand }),
    }).catch(() => {});
    setNotice("Opened WhatsApp and logged TEMPLATE_SENT.");
    onSent?.(`Sent ${templateType} letterhead via WhatsApp.`);
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#1E3A5F] px-6 py-4 text-white">
          <div>
            <h2 className="text-lg font-bold">Official SMV Letterhead Templates (CRM-17-10)</h2>
            <p className="text-xs text-slate-300">
              Standardized SMV letterhead with Two-Bucket Cost enforcement &amp; automatic audit logging.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
          >
            Close
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-700 dark:bg-slate-800/60">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "quotation", label: "1. Quotation" },
                { id: "booking_confirmation", label: "2. Booking Confirmation + Advance" },
                { id: "payment_receipt", label: "3. Payment Receipt" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                onClick={() => setTemplateType(tab.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  templateType === tab.id
                    ? "bg-[#D89B38] text-[#0F172A]"
                    : "bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={handlePrintPdf}
              disabled={!html}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-slate-100 disabled:opacity-50"
            >
              Download / Print PDF
            </button>
            <button
              onClick={handleSendEmail}
              disabled={sending || !clientEmail}
              className="rounded-lg bg-[#1E3A5F] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#162d4a] disabled:opacity-50"
            >
              {sending ? "Sending..." : "Send via Email"}
            </button>
            <button
              onClick={handleSendWhatsApp}
              disabled={!whatsappText}
              className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              Send via WhatsApp
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 bg-white px-6 py-2.5 sm:grid-cols-2 dark:border-slate-700 dark:bg-slate-900">
          <input
            type="text"
            value={indicativeFlightsBand}
            onChange={(e) => setIndicativeFlightsBand(e.target.value)}
            placeholder="Optional Bucket 2 Flights/Train note (e.g. ₹14,000–₹18,000 pp at actuals)"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-800 dark:text-white"
          />
          <input
            type="text"
            value={customNotes}
            onChange={(e) => setCustomNotes(e.target.value)}
            placeholder="Optional Advisor Note (zero prohibited vocabulary)"
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-600 dark:bg-slate-800 dark:text-white"
          />
        </div>

        {notice && (
          <div className="mx-6 mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
            {notice}
          </div>
        )}

        <div className="flex-1 overflow-y-auto bg-slate-100 p-4 dark:bg-slate-950">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">Rendering official SMV letterhead...</div>
          ) : (
            <iframe
              title="SMV Official Letterhead Preview"
              srcDoc={html}
              className="h-[540px] w-full rounded-lg border border-slate-300 bg-white"
            />
          )}
        </div>
      </div>
    </div>
  );
}
