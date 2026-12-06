"use client";

import React, { useEffect, useState } from "react";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import Container from "@/components/layout/Container";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import type { CustomerFamilyPreferences } from "@/lib/customer-auth/types";

type WorkspaceTab = "profile" | "journeys" | "board" | "planner" | "audit";

export default function MyJourneysPage() {
  const { customer, preferences, isLoading, openAuthModal, refreshSession, signOut } = useCustomerAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("profile");

  const [fullName, setFullName] = useState("");
  const [prefs, setPrefs] = useState<Omit<CustomerFamilyPreferences, "customerId" | "updatedAt">>({
    defaultPartyType: "Family",
    adultsCount: 2,
    childrenCount: 0,
    seniorsCount: 0,
    dietaryNotes: "",
    mobilityAccessibilityNotes: "",
    comfortTier: "Curated Comfort",
    pacePreference: "Balanced",
    consentPersonalization: false,
  });
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (customer) {
      setFullName(customer.fullName);
    }
    if (preferences) {
      setPrefs({
        defaultPartyType: preferences.defaultPartyType,
        adultsCount: preferences.adultsCount,
        childrenCount: preferences.childrenCount,
        seniorsCount: preferences.seniorsCount,
        dietaryNotes: preferences.dietaryNotes,
        mobilityAccessibilityNotes: preferences.mobilityAccessibilityNotes,
        comfortTier: preferences.comfortTier,
        pacePreference: preferences.pacePreference,
        consentPersonalization: preferences.consentPersonalization,
      });
    }
  }, [customer, preferences]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await fetch("/api/customer/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName, preferences: prefs }),
      });
      if (res.ok) {
        await refreshSession();
        setSaveMessage("Family profile & preferences saved.");
      } else {
        setSaveMessage("Unable to save changes. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount() {
    setSaving(true);
    try {
      const res = await fetch("/api/customer/profile", { method: "DELETE" });
      if (res.ok) {
        await signOut();
      }
    } finally {
      setSaving(false);
    }
  }

  const tabs: Array<{ id: WorkspaceTab; label: string; badge?: string }> = [
    { id: "profile", label: "Family Profile" },
    { id: "journeys", label: "My Journeys & Synopses", badge: "M2" },
    { id: "board", label: "Family Decision Board", badge: "M2" },
    { id: "planner", label: "Annual Planner", badge: "M4" },
    { id: "audit", label: "Deal Audit", badge: "M4" },
  ];

  return (
    <>
      <Header />
      <main className="min-h-[75vh] bg-[#FFFDFC] py-10 text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
        <Container variant="wide" className="px-4">
          {isLoading ? (
            <div className="rounded-2xl border border-[#2A211C]/10 p-10 text-center text-sm dark:border-white/10">
              Loading your travel workspace...
            </div>
          ) : !customer ? (
            <div className="mx-auto max-w-xl rounded-2xl border border-[#2A211C]/15 bg-white p-10 text-center shadow-sm dark:border-white/15 dark:bg-[#161412]">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#F36523]">
                My Journeys Workspace
              </p>
              <h1 className="mt-2 font-[family-name:var(--font-editorial)] text-3xl font-bold">
                Sign In to Your Travel Hub
              </h1>
              <p className="mt-2 text-sm text-[#2A211C]/75 dark:text-white/75">
                Access your saved family preferences, shortlisted destinations, and Journey Synopses in one place.
              </p>
              <div className="mt-6 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => openAuthModal("signin")}
                  className="rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027]"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => openAuthModal("signup")}
                  className="rounded-full border border-[#2A211C]/20 px-6 py-2.5 text-xs font-bold uppercase tracking-wider hover:border-[#F36523] dark:border-white/20"
                >
                  Create Account
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col justify-between gap-4 border-b border-[#2A211C]/10 pb-5 dark:border-white/10 sm:flex-row sm:items-end">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#F36523]">
                    Traveller Workspace
                  </p>
                  <h1 className="mt-1 font-[family-name:var(--font-editorial)] text-3xl font-bold">
                    {customer.fullName}
                  </h1>
                  <p className="mt-1 text-xs text-[#2A211C]/70 dark:text-white/70">
                    {customer.email} • {customer.mobileE164 || "Mobile pending verification"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={signOut}
                  className="self-start rounded-full border border-[#2A211C]/20 px-4 py-2 text-xs font-semibold hover:border-[#F36523] hover:text-[#F36523] dark:border-white/20"
                >
                  Sign Out
                </button>
              </div>

              {/* Workspace Tabs */}
              <div className="flex flex-wrap gap-2">
                {tabs.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                      activeTab === t.id
                        ? "bg-[#280336] text-white dark:bg-[#F36523]"
                        : "border border-[#2A211C]/15 bg-white text-[#2A211C]/80 hover:border-[#F36523] dark:border-white/15 dark:bg-white/5 dark:text-white/80"
                    }`}
                  >
                    <span>{t.label}</span>
                    {t.badge && (
                      <span className="rounded bg-black/10 px-1.5 py-0.5 text-[10px] dark:bg-white/15">
                        {t.badge}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {activeTab === "profile" ? (
                <form
                  onSubmit={handleSaveProfile}
                  className="grid grid-cols-1 gap-6 rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] lg:grid-cols-2"
                >
                  <div className="space-y-4">
                    <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                      Family &amp; Comfort Preferences
                    </h2>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Full Name</label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Default Party Type</label>
                        <select
                          value={prefs.defaultPartyType}
                          onChange={(e) =>
                            setPrefs({
                              ...prefs,
                              defaultPartyType: e.target.value as CustomerFamilyPreferences["defaultPartyType"],
                            })
                          }
                          className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161412]"
                        >
                          <option value="Family">Family</option>
                          <option value="Couple">Couple</option>
                          <option value="Solo">Solo</option>
                          <option value="Friends">Friends</option>
                          <option value="Multi-Gen">Multi-Gen</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Travel Pace</label>
                        <select
                          value={prefs.pacePreference}
                          onChange={(e) =>
                            setPrefs({
                              ...prefs,
                              pacePreference: e.target.value as CustomerFamilyPreferences["pacePreference"],
                            })
                          }
                          className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161412]"
                        >
                          <option value="Unhurried">Unhurried</option>
                          <option value="Balanced">Balanced</option>
                          <option value="Active">Active</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Adults</label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={prefs.adultsCount}
                          onChange={(e) => setPrefs({ ...prefs, adultsCount: Number(e.target.value) })}
                          className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Children</label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={prefs.childrenCount}
                          onChange={(e) => setPrefs({ ...prefs, childrenCount: Number(e.target.value) })}
                          className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Seniors</label>
                        <input
                          type="number"
                          min={0}
                          max={20}
                          value={prefs.seniorsCount}
                          onChange={(e) => setPrefs({ ...prefs, seniorsCount: Number(e.target.value) })}
                          className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Dietary Preferences</label>
                      <textarea
                        rows={2}
                        value={prefs.dietaryNotes}
                        onChange={(e) => setPrefs({ ...prefs, dietaryNotes: e.target.value })}
                        placeholder="e.g. Vegetarian, Jain meals, nut allergy"
                        className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold">Mobility &amp; Accessibility Notes</label>
                      <textarea
                        rows={2}
                        value={prefs.mobilityAccessibilityNotes}
                        onChange={(e) => setPrefs({ ...prefs, mobilityAccessibilityNotes: e.target.value })}
                        placeholder="e.g. Ground-floor rooms for seniors, minimal steep stairs"
                        className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                      />
                    </div>
                    <label className="flex items-start gap-2.5 text-xs">
                      <input
                        type="checkbox"
                        checked={prefs.consentPersonalization}
                        onChange={(e) => setPrefs({ ...prefs, consentPersonalization: e.target.checked })}
                        className="mt-0.5 accent-[#F36523]"
                      />
                      <span>
                        Allow Search My Vacation to use these preferences to tailor future destination matches.
                      </span>
                    </label>

                    {saveMessage && (
                      <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        {saveMessage}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                      <button
                        type="submit"
                        disabled={saving}
                        className="rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027] disabled:opacity-50"
                      >
                        {saving ? "Saving..." : "Save Family Profile"}
                      </button>

                      {!confirmDelete ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="text-xs text-red-600 hover:underline dark:text-red-400"
                        >
                          Delete My Account
                        </button>
                      ) : (
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleDeleteAccount}
                            className="rounded-full bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDelete(false)}
                            className="text-xs underline"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </form>
              ) : (
                <div className="rounded-2xl border border-[#2A211C]/10 bg-white p-10 text-center dark:border-white/10 dark:bg-[#161412]">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[#F36523]">
                    Coming in Next R1.6 Milestone
                  </p>
                  <h2 className="mt-2 font-[family-name:var(--font-editorial)] text-2xl font-bold">
                    {tabs.find((t) => t.id === activeTab)?.label}
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-[#2A211C]/70 dark:text-white/70">
                    Your account and family preferences are ready. This module activates automatically as the next R1.6 milestone ships.
                  </p>
                </div>
              )}
            </div>
          )}
        </Container>
      </main>
      <PublicFooter />
    </>
  );
}
