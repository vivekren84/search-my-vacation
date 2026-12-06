"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  RAAHI_MEMBERSHIP_TIERS,
  type MembershipTierConfig,
  type MembershipTierId,
} from "@/config/raahi-membership.config";
import type { EffectiveMembershipSummary } from "@/lib/raahi/membership-service";

export function MembershipTab() {
  const [summary, setSummary] = useState<EffectiveMembershipSummary | null>(null);
  const [cashfreeConfigured, setCashfreeConfigured] = useState(false);
  const [cashfreeEnv, setCashfreeEnv] = useState<"sandbox" | "production">("sandbox");
  const [isLoading, setIsLoading] = useState(true);
  const [checkingOutTier, setCheckingOutTier] = useState<MembershipTierId | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadMembership = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/membership", { cache: "no-store" });
      const data = await res.json();
      if (data.ok && data.summary) {
        setSummary(data.summary);
        setCashfreeConfigured(Boolean(data.cashfreeConfigured));
        if (data.cashfreeEnv === "production" || data.cashfreeEnv === "sandbox") {
          setCashfreeEnv(data.cashfreeEnv);
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembership();
  }, [loadMembership]);

  async function handleCheckout(tierId: MembershipTierId, sandboxDemo = false) {
    setCheckingOutTier(tierId);
    setFeedback(null);
    try {
      const res = await fetch("/api/customer/membership/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier: tierId, sandboxDemoActivate: sandboxDemo }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback(data.message || "Could not start checkout right now.");
        return;
      }
      if (data.mode === "sandbox_demo") {
        setFeedback(
          `${data.message} GST Invoice: ${data.invoiceNumber}. Your SMV credit is now available below.`
        );
        await loadMembership();
        return;
      }
      if (data.mode === "cashfree" && data.paymentSessionId) {
        setFeedback(
          `Cashfree ${cashfreeEnv} order ${data.orderId} created. Payment Session: ${data.paymentSessionId}`
        );
      }
    } finally {
      setCheckingOutTier(null);
    }
  }

  if (isLoading) {
    return (
      <div className="rounded-3xl border border-[#e4d2b5] bg-white p-8 text-sm text-[#5B3712] dark:border-white/10 dark:bg-[#161412] dark:text-white/70">
        Loading your Raahi Travel Club &amp; Credit Ledger…
      </div>
    );
  }

  const tiersList: MembershipTierConfig[] = [
    RAAHI_MEMBERSHIP_TIERS.explorer_free,
    RAAHI_MEMBERSHIP_TIERS.blueprint_pass,
    RAAHI_MEMBERSHIP_TIERS.travel_club,
  ];

  const activeTierId = summary?.activeTier.id || "explorer_free";

  return (
    <div className="space-y-8">
      {/* Current Entitlements Banner */}
      <div className="rounded-3xl border border-[#e4d2b5] bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F36523]">
              Active Membership Tier
            </p>
            <h2 className="mt-1 font-[family-name:var(--font-editorial)] text-2xl font-bold text-[#2A211C] dark:text-white">
              {summary?.activeTier.name || "Raahi Explorer"}
            </h2>
            {summary?.activeSubscription?.valid_until && (
              <p className="mt-1 text-xs text-[#5B3712] dark:text-white/65">
                Valid until{" "}
                {new Date(summary.activeSubscription.valid_until).toLocaleDateString("en-IN", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
                {summary.activeSubscription.gst_invoice_number
                  ? ` · Invoice ${summary.activeSubscription.gst_invoice_number}`
                  : ""}
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-3">
            <div className="rounded-2xl border border-[#e4d2b5] bg-[#FFF8EE] px-4 py-2.5 text-center dark:border-white/10 dark:bg-white/5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#ad762d] dark:text-[#F5951C]">
                Deal Audits Left
              </p>
              <p className="text-xl font-bold text-[#2A211C] dark:text-white">
                {summary?.dealAuditsRemaining ?? 0}
              </p>
            </div>
            <div className="rounded-2xl border border-[#e4d2b5] bg-[#FFF8EE] px-4 py-2.5 text-center dark:border-white/10 dark:bg-white/5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#ad762d] dark:text-[#F5951C]">
                Available SMV Credit
              </p>
              <p className="text-xl font-bold text-emerald-700 dark:text-emerald-400">
                ₹{(summary?.availableCreditsInr ?? 0).toLocaleString("en-IN")}
              </p>
            </div>
          </div>
        </div>

        {feedback && (
          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-800 dark:text-emerald-300">
            {feedback}
          </div>
        )}
      </div>

      {/* Membership Tiers */}
      <div className="grid gap-5 md:grid-cols-3">
        {tiersList.map((tier) => {
          const isCurrent = activeTierId === tier.id;
          return (
            <div
              key={tier.id}
              className={`flex flex-col rounded-3xl border p-6 shadow-sm transition ${
                tier.id === "travel_club"
                  ? "border-[#F36523] bg-[#FFF8EE] dark:border-[#F5951C]/60 dark:bg-[#1E1914]"
                  : "border-[#e4d2b5] bg-white dark:border-white/10 dark:bg-[#161412]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-[family-name:var(--font-editorial)] text-xl font-bold text-[#2A211C] dark:text-white">
                  {tier.name}
                </h3>
                {isCurrent && (
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                    Current
                  </span>
                )}
              </div>
              <p className="mt-2 text-2xl font-bold text-[#F36523]">{tier.billingLabel}</p>

              <ul className="mt-4 flex-1 space-y-2 text-xs text-[#5B3712] dark:text-white/75">
                {tier.highlights.map((h) => (
                  <li key={h}>• {h}</li>
                ))}
              </ul>

              {tier.id !== "explorer_free" && !isCurrent && (
                <div className="mt-6 space-y-2">
                  {cashfreeConfigured ? (
                    <button
                      type="button"
                      disabled={checkingOutTier === tier.id}
                      onClick={() => void handleCheckout(tier.id, false)}
                      className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027] disabled:opacity-60"
                    >
                      {checkingOutTier === tier.id
                        ? "Starting Checkout…"
                        : `Upgrade via Cashfree (₹${tier.priceInr})`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={checkingOutTier === tier.id}
                      onClick={() => void handleCheckout(tier.id, true)}
                      className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027] disabled:opacity-60"
                    >
                      {checkingOutTier === tier.id
                        ? "Activating…"
                        : `Activate Pass (Pre-Prod Sandbox · ₹${tier.priceInr})`}
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Credit Ledger */}
      <div className="rounded-3xl border border-[#e4d2b5] bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] sm:p-8">
        <h3 className="font-[family-name:var(--font-editorial)] text-xl font-bold text-[#2A211C] dark:text-white">
          SMV Booking Credit Ledger
        </h3>
        <p className="mt-1 text-xs text-[#5B3712] dark:text-white/65">
          Eligible credits automatically adjust against your next custom Search My Vacation booking.
        </p>

        {!summary?.credits || summary.credits.length === 0 ? (
          <p className="mt-4 text-xs text-[#5B3712]/80 dark:text-white/55">
            No booking credits issued yet. Upgrade to a Blueprint Pass or Travel Club to unlock adjustable credits.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#e4d2b5] text-[10px] uppercase tracking-wider text-[#ad762d] dark:border-white/10">
                  <th className="py-2 pr-4">Tier</th>
                  <th className="py-2 pr-4">Credit</th>
                  <th className="py-2 pr-4">Min Trip Value</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2">Expires</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e4d2b5]/50 dark:divide-white/10">
                {summary.credits.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-4 font-semibold">
                      {RAAHI_MEMBERSHIP_TIERS[c.tier as MembershipTierId]?.name || c.tier}
                    </td>
                    <td className="py-2.5 pr-4 font-bold text-emerald-700 dark:text-emerald-400">
                      ₹{c.credit_amount_inr.toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 pr-4">
                      ≥ ₹{c.min_trip_value_inr.toLocaleString("en-IN")}
                    </td>
                    <td className="py-2.5 pr-4 uppercase font-semibold">{c.status}</td>
                    <td className="py-2.5">
                      {new Date(c.expires_at).toLocaleDateString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
