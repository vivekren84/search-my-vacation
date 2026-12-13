"use client";

import { useEffect, useState } from "react";

interface PlanConfig {
  plan_code: string;
  display_name: string;
  pricing_paused: boolean;
  price_inr: number;
  deal_audit_quota: number;
  credit_amount_inr: number;
  min_booking_amount_inr: number;
  validity_days: number;
  is_active: boolean;
}

interface MembershipConfigsModalProps {
  isOpen: boolean;
  callerEmail: string;
  onClose: () => void;
}

export function MembershipConfigsModal({ isOpen, callerEmail, onClose }: MembershipConfigsModalProps) {
  const [configs, setConfigs] = useState<PlanConfig[]>([]);
  const [loading, setLoading] = useState(false);
  const [savingCode, setSavingCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    fetch("/api/portal/crm/membership-configs", {
      headers: { "x-staff-email": callerEmail },
      cache: "no-store",
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.ok) setConfigs(d.configs || []);
      })
      .finally(() => setLoading(false));
  }, [isOpen, callerEmail]);

  function updateField(planCode: string, key: keyof PlanConfig, value: unknown) {
    setConfigs((prev) =>
      prev.map((c) => (c.plan_code === planCode ? { ...c, [key]: value } : c))
    );
  }

  async function handleSave(cfg: PlanConfig) {
    setSavingCode(cfg.plan_code);
    setNotice(null);
    try {
      const res = await fetch("/api/portal/crm/membership-configs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify(cfg),
      });
      const d = await res.json();
      if (res.ok && d.ok) {
        setNotice(`Saved ${cfg.display_name} configuration.`);
      } else {
        setNotice(d.message || "Failed to save configuration.");
      }
    } finally {
      setSavingCode(null);
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F263A] px-6 py-4 text-white dark:border-slate-700">
          <div>
            <h2 className="text-lg font-bold">Raahi Tier &amp; Entitlement Configs (CRM-17-03)</h2>
            <p className="text-xs text-slate-300">
              Commercial INR pricing remains paused until partner sign-off; entitlements &amp; credit rules are configurable here.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
          >
            Close
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {notice && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-medium text-emerald-800">
              {notice}
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading configurations...</div>
          ) : (
            configs.map((cfg) => (
              <div
                key={cfg.plan_code}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 dark:border-slate-700 dark:bg-slate-800/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{cfg.display_name}</h3>
                    <span className="font-mono text-[11px] text-slate-500">{cfg.plan_code}</span>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={cfg.pricing_paused}
                      onChange={(e) => updateField(cfg.plan_code, "pricing_paused", e.target.checked)}
                    />
                    Pricing Paused
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Price (INR)</span>
                    <input
                      type="number"
                      value={cfg.price_inr}
                      disabled={cfg.pricing_paused}
                      onChange={(e) => updateField(cfg.plan_code, "price_inr", Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Compare Deals Quota</span>
                    <input
                      type="number"
                      value={cfg.deal_audit_quota}
                      onChange={(e) => updateField(cfg.plan_code, "deal_audit_quota", Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-600 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Credit (INR)</span>
                    <input
                      type="number"
                      value={cfg.credit_amount_inr}
                      onChange={(e) => updateField(cfg.plan_code, "credit_amount_inr", Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-600 dark:bg-slate-900"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="font-semibold text-slate-600 dark:text-slate-300">Min Booking (INR)</span>
                    <input
                      type="number"
                      value={cfg.min_booking_amount_inr}
                      onChange={(e) => updateField(cfg.plan_code, "min_booking_amount_inr", Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-600 dark:bg-slate-900"
                    />
                  </label>
                </div>

                <div className="flex justify-end">
                  <button
                    disabled={savingCode === cfg.plan_code}
                    onClick={() => handleSave(cfg)}
                    className="rounded-lg bg-[#F36523] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#d95317] disabled:opacity-50"
                  >
                    {savingCode === cfg.plan_code ? "Saving..." : "Save Plan"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
