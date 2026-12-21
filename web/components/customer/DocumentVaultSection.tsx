"use client";

import { useCallback, useEffect, useState } from "react";

interface VaultDoc {
  id: string;
  doc_type: "passport" | "aadhaar" | "pan" | "other";
  doc_label: string;
  masked_number: string;
  expiry_date?: string | null;
  storage_mode?: "single_trip" | "profile_vault";
  parental_consent_verified?: boolean;
  uploaded_by_role?: string;
  created_at: string;
}

export function DocumentVaultSection() {
  const [docs, setDocs] = useState<VaultDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [docType, setDocType] = useState<"passport" | "aadhaar" | "pan" | "other">("passport");
  const [saveToProfileVault, setSaveToProfileVault] = useState(false);
  const [isMinorTraveler, setIsMinorTraveler] = useState(false);
  const [parentalConsent, setParentalConsent] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState<boolean>(false);
  const [docLabel, setDocLabel] = useState("");
  const [docNumber, setDocNumber] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [fileData, setFileData] = useState<{ base64: string; name: string; mime: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Step-Up OTP Reveal State
  const [revealDocId, setRevealDocId] = useState<string | null>(null);
  const [otpChannel, setOtpChannel] = useState<"email" | "sms">("email");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [revealed, setRevealed] = useState<{ id: string; fullNumber: string; signedUrl: string | null } | null>(null);

  const loadDocs = useCallback(async () => {
    setLoading(true);
    try {
      const [res, consentRes] = await Promise.all([
        fetch("/api/customer/documents", { cache: "no-store" }),
        fetch("/api/customer/consents", { cache: "no-store" }),
      ]);
      const d = await res.json();
      if (d.ok) setDocs(d.documents || []);
      if (consentRes.ok) {
        const cd = await consentRes.json();
        setMarketingConsent(cd?.latestByPurpose?.marketing_updates?.action === "granted");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      setFileData({
        base64: String(reader.result || ""),
        name: f.name,
        mime: f.type || "application/octet-stream",
      });
    };
    reader.readAsDataURL(f);
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!docNumber.trim()) return;
    if (isMinorTraveler && !parentalConsent) {
      setNotice("Parental / guardian consent is required for travelers under 18.");
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/customer/documents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType,
          documentScope:
            docType === "pan" ? "lead_payer_pan" : docType === "passport" ? "traveler_passport" : "general",
          storageMode: saveToProfileVault ? "profile_vault" : "single_trip",
          parentalConsentVerified: isMinorTraveler ? parentalConsent : false,
          docLabel: docLabel || docType.toUpperCase(),
          documentNumber: docNumber,
          expiryDate: expiryDate || null,
          fileBase64: fileData?.base64,
          fileName: fileData?.name,
          mimeType: fileData?.mime,
        }),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        setDocNumber("");
        setDocLabel("");
        setExpiryDate("");
        setFileData(null);
        setSaveToProfileVault(false);
        setIsMinorTraveler(false);
        setParentalConsent(false);
        setNotice(
          saveToProfileVault
            ? "Document saved to your Opt-In Profile Vault (you can permanently delete it anytime)."
            : "Document saved for Single-Trip verification (auto-purged after trip completion & refund window)."
        );
        await loadDocs();
      } else {
        setNotice(d.message || "Unable to upload document.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleMarketingConsent(nextGranted: boolean) {
    setMarketingConsent(nextGranted);
    await fetch("/api/customer/consents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose: "marketing_updates",
        noticeVersion: "dpdp-2025-v1",
        action: nextGranted ? "granted" : "withdrawn",
        channel: "my_journeys_vault",
      }),
    }).catch(() => {});
  }

  async function handleDelete(id: string) {
    await fetch(`/api/customer/documents?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (revealed?.id === id) setRevealed(null);
    await loadDocs();
  }

  async function handleSendStepUpOtp() {
    setNotice(null);
    const res = await fetch("/api/customer/documents/reveal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "send_otp", channel: otpChannel }),
    });
    const d = await res.json();
    if (d.ok) {
      setOtpSent(true);
      setNotice(d.message);
    } else {
      setNotice(d.message || "Unable to send OTP.");
    }
  }

  async function handleVerifyReveal(e: React.FormEvent) {
    e.preventDefault();
    if (!revealDocId || !otpCode.trim()) return;
    const res = await fetch("/api/customer/documents/reveal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "verify_and_reveal",
        channel: otpChannel,
        documentId: revealDocId,
        otpCode: otpCode.trim(),
      }),
    });
    const d = await res.json();
    if (res.ok && d.ok) {
      setRevealed({ id: revealDocId, fullNumber: d.fullNumber, signedUrl: d.signedUrl });
      setRevealDocId(null);
      setOtpSent(false);
      setOtpCode("");
    } else {
      setNotice(d.message || "Invalid verification code.");
    }
  }

  return (
    <div className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] space-y-4">
      <div>
        <h3 className="font-[family-name:var(--font-editorial)] text-lg font-bold">
          Two-Mode Travel Document Vault (DPDP Rules, 2025 Compliant)
        </h3>
        <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
          By default, uploads are stored strictly for your active trip and auto-purged after trip completion. Opt in below only if you want documents retained in your Profile Vault. Numbers stay masked until verified via step-up OTP.
        </p>
      </div>

      {notice && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/30 dark:text-amber-200">
          {notice}
        </div>
      )}

      <form onSubmit={handleUpload} className="grid grid-cols-1 gap-2.5 sm:grid-cols-5 text-xs">
        <select
          value={docType}
          onChange={(e) => setDocType(e.target.value as "passport" | "aadhaar" | "pan" | "other")}
          className="rounded-xl border border-[#e4d2b5] bg-white px-3 py-2 dark:border-white/15 dark:bg-black/30"
        >
          <option value="passport">Passport (All Travelers — Intl)</option>
          <option value="pan">PAN (Lead Payer — Intl)</option>
          <option value="aadhaar">Aadhaar</option>
          <option value="other">Other ID</option>
        </select>
        <input
          type="text"
          value={docLabel}
          onChange={(e) => setDocLabel(e.target.value)}
          placeholder="Label (e.g. Vivek Passport)"
          className="rounded-xl border border-[#e4d2b5] bg-white px-3 py-2 dark:border-white/15 dark:bg-black/30"
        />
        <input
          type="text"
          required
          value={docNumber}
          onChange={(e) => setDocNumber(e.target.value)}
          placeholder="Document Number *"
          className="rounded-xl border border-[#e4d2b5] bg-white px-3 py-2 dark:border-white/15 dark:bg-black/30"
        />
        <input
          type="date"
          value={expiryDate}
          onChange={(e) => setExpiryDate(e.target.value)}
          title="Expiry Date (Optional)"
          className="rounded-xl border border-[#e4d2b5] bg-white px-3 py-2 dark:border-white/15 dark:bg-black/30"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[#F36523] px-4 py-2 font-bold text-white hover:bg-[#d95317] disabled:opacity-50"
        >
          {saving ? "Saving..." : "+ Save to Vault"}
        </button>
        <div className="sm:col-span-5 flex flex-wrap items-center gap-4 text-[11px] text-[#2A211C]/70 dark:text-white/70">
          <input type="file" accept=".pdf,image/*" onChange={handleFileSelect} className="text-xs" />
          {fileData && <span>Attached: {fileData.name}</span>}
        </div>
        <div className="sm:col-span-5 space-y-2 rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-3 text-[11px] dark:border-white/10 dark:bg-white/5">
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={saveToProfileVault}
              onChange={(e) => setSaveToProfileVault(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 accent-[#F36523]"
            />
            <span>
              <strong>Save this document securely in my profile for faster future bookings</strong> (optional — leave unchecked for single-trip auto-purge post-trip).
            </span>
          </label>
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isMinorTraveler}
              onChange={(e) => {
                setIsMinorTraveler(e.target.checked);
                if (!e.target.checked) setParentalConsent(false);
              }}
              className="mt-0.5 h-3.5 w-3.5 accent-[#F36523]"
            />
            <span>This document belongs to a traveler aged under 18 (minor).</span>
          </label>
          {isMinorTraveler && (
            <label className="ml-5 flex items-start gap-2 cursor-pointer text-[#B84B14] dark:text-[#F5951C]">
              <input
                type="checkbox"
                checked={parentalConsent}
                onChange={(e) => setParentalConsent(e.target.checked)}
                className="mt-0.5 h-3.5 w-3.5 accent-[#F36523]"
              />
              <span>
                I confirm I am the parent / legal guardian and provide verifiable consent to process this minor’s travel document strictly for trip fulfillment (zero marketing/profiling).
              </span>
            </label>
          )}
        </div>
      </form>

      {/* DPDP Standalone Marketing Consent & Grievance Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] px-4 py-2.5 text-[11px] dark:border-white/10 dark:bg-white/5">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={marketingConsent}
            onChange={(e) => handleToggleMarketingConsent(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#F36523]"
          />
          <span>Receive curated seasonal travel updates (unchecked by default; withdraw anytime)</span>
        </label>
        <span className="text-[#5E524A] dark:text-white/60">
          Grievance Officer: bookings@searchmyvacation.com
        </span>
      </div>

      {loading ? (
        <p className="text-xs text-[#2A211C]/60 dark:text-white/60">Loading vault...</p>
      ) : docs.length === 0 ? (
        <p className="text-xs text-[#2A211C]/60 dark:text-white/60">No documents uploaded yet.</p>
      ) : (
        <div className="space-y-2">
          {docs.map((doc) => {
            const isRevealed = revealed?.id === doc.id;
            return (
              <div
                key={doc.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e4d2b5] bg-[#FFFDFC] p-3 text-xs dark:border-white/10 dark:bg-white/5"
              >
                <div>
                  <p className="font-bold">
                    {doc.doc_label}{" "}
                    <span className="ml-1.5 font-mono text-[#F36523]">
                      {isRevealed ? revealed.fullNumber : doc.masked_number}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#2A211C]/60 dark:text-white/60">
                    Type: {doc.doc_type.toUpperCase()}
                    {doc.expiry_date ? ` • Expires ${doc.expiry_date}` : ""}
                  </p>
                  {isRevealed && revealed.signedUrl && (
                    <a
                      href={revealed.signedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-block font-semibold text-emerald-700 underline dark:text-emerald-300"
                    >
                      View Scan (expires in 60s)
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {!isRevealed && (
                    <button
                      type="button"
                      onClick={() => {
                        setRevealDocId(doc.id);
                        setOtpSent(false);
                        setOtpCode("");
                      }}
                      className="rounded-lg border border-[#1E3A5F] px-2.5 py-1 text-[11px] font-bold text-[#1E3A5F] dark:border-[#F5951C] dark:text-[#F5951C]"
                    >
                      Reveal (OTP)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(doc.id)}
                    className="rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {revealDocId && (
        <form onSubmit={handleVerifyReveal} className="rounded-xl border border-[#1E3A5F]/30 bg-slate-50 p-3.5 text-xs space-y-2.5 dark:border-white/15 dark:bg-black/30">
          <p className="font-bold">Step-Up OTP Verification Required to Reveal Full Number</p>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={otpChannel}
              onChange={(e) => setOtpChannel(e.target.value as "email" | "sms")}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 dark:border-white/15 dark:bg-slate-900"
            >
              <option value="email">Email OTP</option>
              <option value="sms">SMS OTP</option>
            </select>
            <button
              type="button"
              onClick={handleSendStepUpOtp}
              className="rounded-lg bg-[#1E3A5F] px-3 py-1 font-bold text-white"
            >
              {otpSent ? "Resend OTP" : "Send Verification Code"}
            </button>
            {otpSent && (
              <>
                <input
                  type="text"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="Enter 6-digit OTP"
                  className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-mono dark:border-white/15 dark:bg-slate-900"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-[#F36523] px-3 py-1 font-bold text-white"
                >
                  Verify &amp; Reveal
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setRevealDocId(null)}
              className="ml-auto text-slate-500 underline"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
