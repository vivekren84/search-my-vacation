"use client";

import React, { useState } from "react";
import {
  checkPassportSixMonthRule,
  isInternationalTrip,
  VISA_STATUS_STAGES,
} from "@/lib/portal/r172-passport-dpdp";

interface IntlPassportVisaGuardPanelProps {
  trip: Record<string, any>;
  companions: Array<Record<string, any>>;
  onSaved: (msg: string) => Promise<void> | void;
}

export function IntlPassportVisaGuardPanel({
  trip,
  companions,
  onSaved,
}: IntlPassportVisaGuardPanelProps) {
  // Strict MH-01 Risk Mitigation: Never render on Domestic trips
  if (!isInternationalTrip(trip?.trip_type)) {
    return null;
  }

  return <IntlPassportVisaGuardInner trip={trip} companions={companions} onSaved={onSaved} />;
}

function IntlPassportVisaGuardInner({
  trip,
  companions,
  onSaved,
}: IntlPassportVisaGuardPanelProps) {
  const [visaStatus, setVisaStatus] = useState<string>(trip.visa_status || "Not Started");
  const [visaApptDate, setVisaApptDate] = useState<string>(
    trip.visa_appointment_date ? String(trip.visa_appointment_date).slice(0, 10) : ""
  );
  const [visaReminder, setVisaReminder] = useState<boolean>(Boolean(trip.visa_reminder_enabled));
  const [visaNotes, setVisaNotes] = useState<string>(trip.visa_notes || "");
  const [saving, setSaving] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const passportChecks = companions.map((c) => {
    const expiry = c.passport_expiry || c.workspace_client_companions?.passport_expiry || null;
    const name = c.full_name || c.workspace_client_companions?.full_name || "Traveller";
    const check = checkPassportSixMonthRule({
      tripType: trip.trip_type,
      passportExpiryDate: expiry,
      tripReturnDate: trip.end_date || trip.start_date || null,
    });
    return { id: String(c.id || name), name, expiry, check };
  });

  const flaggedPassports = passportChecks.filter(
    (p) => p.check.status === "expired" || p.check.status === "within_180_days"
  );

  async function handleSaveVisa(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/portal/crm/trips/${encodeURIComponent(trip.id)}/visa`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          visaStatus,
          visaAppointmentDate: visaApptDate || null,
          visaReminderEnabled: visaReminder,
          visaNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMsg(data.message || "Failed to update visa status.");
      } else {
        await onSaved("International Visa Readiness updated.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 rounded-xl border border-[#F5951C]/40 bg-[#FFF8EE] p-4 dark:bg-[#F5951C]/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-[#B84B14] dark:text-[#F5951C]">
            International 6-Month Passport &amp; Visa Readiness (MH-01)
          </h4>
          <p className="text-[11px] text-[#5E524A] dark:text-zinc-300">
            Validates passport expiry &ge; 180 days past return date ({trip.end_date || "TBD"}).
          </p>
        </div>
        {flaggedPassports.length > 0 && (
          <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
            {flaggedPassports.length} Passport Warning{flaggedPassports.length > 1 ? "s" : ""}
          </span>
        )}
      </div>

      {flaggedPassports.length > 0 && (
        <div className="space-y-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-[11px] text-rose-800 dark:text-rose-200">
          {flaggedPassports.map((fp) => (
            <p key={fp.id}>
              <strong>{fp.name}:</strong> {fp.check.message}
            </p>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-[11px] text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSaveVisa} className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
        <label className="space-y-1">
          <span className="text-[11px] font-semibold">Visa Stage</span>
          <select
            value={visaStatus}
            onChange={(e) => setVisaStatus(e.target.value)}
            className="w-full rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161413]"
          >
            {VISA_STATUS_STAGES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="text-[11px] font-semibold">Visa Appointment Date</span>
          <input
            type="date"
            value={visaApptDate}
            onChange={(e) => setVisaApptDate(e.target.value)}
            className="w-full rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161413]"
          />
        </label>
        <div className="flex items-end pb-1">
          <label className="inline-flex items-center gap-2 text-[11px] font-semibold">
            <input
              type="checkbox"
              checked={visaReminder}
              onChange={(e) => setVisaReminder(e.target.checked)}
              className="h-4 w-4 accent-[#F36523]"
            />
            Surface reminder in CRM-17-09
          </label>
        </div>
        <div className="sm:col-span-2">
          <input
            type="text"
            value={visaNotes}
            onChange={(e) => setVisaNotes(e.target.value)}
            placeholder="Visa center / VFS / embassy notes..."
            className="w-full rounded-lg border border-[#EADFD2] bg-white px-2.5 py-1.5 text-xs dark:border-white/15 dark:bg-[#161413]"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#F36523] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#DF5616] disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save Visa Tracker"}
          </button>
        </div>
      </form>
    </div>
  );
}
