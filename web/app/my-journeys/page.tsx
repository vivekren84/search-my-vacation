"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import Container from "@/components/layout/Container";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import { DocumentVaultSection } from "@/components/customer/DocumentVaultSection";
import {
  RELATIONSHIP_OPTIONS,
  isMinorAgeGroupAllowed,
  isSeniorAgeGroupAllowed,
  normalizeRelationshipKey,
  validateHouseholdMemberInput,
} from "@/lib/validations/household";
import type { CustomerFamilyPreferences } from "@/lib/customer-auth/types";
import type {
  CustomerEnquirySummary,
  FamilyAgeGroup,
  FamilyDecisionBoard,
  FamilyMemberRecord,
} from "@/lib/customer-journeys/types";
import { getDefaultSelectedMemberIds } from "@/lib/customer-journeys/party-helpers";
import { isRaahiPublicEnabled, STAY_CATEGORY_OPTIONS } from "@/config/raahi.config";
import { AnnualPlannerTab } from "@/components/raahi/AnnualPlannerTab";
import { MembershipTab } from "@/components/raahi/MembershipTab";

type WorkspaceTab = "profile" | "journeys" | "board" | "planner" | "membership";

export default function MyJourneysPage() {
  const router = useRouter();
  const { customer, pendingMobileVerification, preferences, wishlist, toggleWishlist, isLoading, refreshSession, signOut } =
    useCustomerAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("journeys");

  useEffect(() => {
    if (!isLoading && pendingMobileVerification && !customer) {
      router.replace("/login?tab=complete_mobile");
    }
  }, [isLoading, pendingMobileVerification, customer, router]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (tabParam === "audit") {
      setActiveTab("membership");
    } else if (tabParam === "profile") {
      router.replace("/my-journeys/profile");
    } else if (
      tabParam === "journeys" ||
      tabParam === "board" ||
      tabParam === "planner" ||
      tabParam === "membership"
    ) {
      setActiveTab(tabParam);
    }
  }, []);

  // Profile & Preferences
  const [fullName, setFullName] = useState("");
  const [prefs, setPrefs] = useState<Omit<CustomerFamilyPreferences, "customerId" | "updatedAt">>({
    defaultPartyType: "Family",
    adultsCount: 2,
    childrenCount: 0,
    seniorsCount: 0,
    dietaryNotes: "",
    mobilityAccessibilityNotes: "",
    comfortTier: "Curated Comfort",
    preferredStayCategory: "4-Star Premier",
    pacePreference: "Balanced",
    consentPersonalization: false,
  });
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [deletionStatus, setDeletionStatus] = useState<string>("none");
  const [deletionRequestedAt, setDeletionRequestedAt] = useState<string | null>(null);
  const [showDeletionModal, setShowDeletionModal] = useState(false);
  const [deletionReason, setDeletionReason] = useState("");
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [deletionNotice, setDeletionNotice] = useState<string | null>(null);

  // Saved Raahi TripFit plans
  const [raahiPlans, setRaahiPlans] = useState<
    Array<{ id: string; title: string; travel_month: string; nights: number; departure_city: string; moods: string[] }>
  >([]);

  // Named Family Roster (ACCT-01 extension)
  const [familyMembers, setFamilyMembers] = useState<FamilyMemberRecord[]>([]);
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberRelation, setNewMemberRelation] = useState("spouse");
  const [newMemberAgeGroup, setNewMemberAgeGroup] = useState<FamilyAgeGroup>("Adult");
  const [newMemberDob, setNewMemberDob] = useState("");
  const [newMemberDietary, setNewMemberDietary] = useState("");
  const [newMemberMobility, setNewMemberMobility] = useState("");
  const [newMemberPassport, setNewMemberPassport] = useState("");
  const [newMemberPassportExpiry, setNewMemberPassportExpiry] = useState("");
  const [familyError, setFamilyError] = useState<string | null>(null);
  const [familyWarning, setFamilyWarning] = useState<string | null>(null);
  const [addingMember, setAddingMember] = useState(false);

  // Saved Enquiries & Synopses (ACCT-03)
  const [enquiries, setEnquiries] = useState<CustomerEnquirySummary[]>([]);

  // Family Decision Boards (PO-04)
  const [boards, setBoards] = useState<FamilyDecisionBoard[]>([]);
  const [selectedWishlistSlugs, setSelectedWishlistSlugs] = useState<string[]>([]);
  const [boardTitle, setBoardTitle] = useState("Our Next Family Trip");
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [boardFeedback, setBoardFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && !customer) {
      router.replace("/login");
    }
  }, [customer, isLoading, router]);

  useEffect(() => {
    if (customer) setFullName(customer.fullName);
    if (preferences) {
      setPrefs({
        defaultPartyType: preferences.defaultPartyType,
        adultsCount: preferences.adultsCount,
        childrenCount: preferences.childrenCount,
        seniorsCount: preferences.seniorsCount,
        dietaryNotes: preferences.dietaryNotes,
        mobilityAccessibilityNotes: preferences.mobilityAccessibilityNotes,
        comfortTier: preferences.comfortTier,
        preferredStayCategory: preferences.preferredStayCategory || "4-Star Premier",
        pacePreference: preferences.pacePreference,
        consentPersonalization: preferences.consentPersonalization,
      });
    }
  }, [customer, preferences]);

  const loadWorkspaceData = useCallback(async () => {
    if (!customer) return;
    const [membersRes, journeysRes, boardsRes, raahiRes, delRes] = await Promise.all([
      fetch("/api/customer/family-members", { cache: "no-store" }),
      fetch("/api/customer/journeys", { cache: "no-store" }),
      fetch("/api/customer/boards", { cache: "no-store" }),
      fetch("/api/customer/raahi-plans", { cache: "no-store" }),
      fetch("/api/customer/account-deletion", { cache: "no-store" }),
    ]);
    if (membersRes.ok) {
      const mData = await membersRes.json();
      const loadedMembers: FamilyMemberRecord[] = Array.isArray(mData.members) ? mData.members : [];
      setFamilyMembers(loadedMembers);
      // Default ONLY client primary Self checked for new trip/board
      setSelectedMemberIds(getDefaultSelectedMemberIds(loadedMembers));
    }
    if (journeysRes.ok) {
      const jData = await journeysRes.json();
      setEnquiries(Array.isArray(jData.enquiries) ? jData.enquiries : []);
    }
    if (boardsRes.ok) {
      const bData = await boardsRes.json();
      setBoards(Array.isArray(bData.boards) ? bData.boards : []);
    }
    if (raahiRes.ok) {
      const rData = await raahiRes.json();
      setRaahiPlans(Array.isArray(rData.plans) ? rData.plans : []);
    }
    if (delRes.ok) {
      const dData = await delRes.json();
      setDeletionStatus(dData.accountDeletionStatus || "none");
      setDeletionRequestedAt(dData.accountDeletionRequestedAt || null);
    }
  }, [customer]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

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

  async function handleAddFamilyMember(e: React.FormEvent) {
    e.preventDefault();
    setFamilyError(null);
    setFamilyWarning(null);

    const hasActiveSpouse = familyMembers.some(
      (m) => !m.isPrimarySelf && normalizeRelationshipKey(m.relation) === "spouse"
    );
    const effectiveRel =
      hasActiveSpouse && normalizeRelationshipKey(newMemberRelation) === "spouse"
        ? "child"
        : newMemberRelation;
    const relKey = normalizeRelationshipKey(effectiveRel);
    const minorAllowed = isMinorAgeGroupAllowed(relKey);
    const seniorAllowed = isSeniorAgeGroupAllowed(relKey);
    const effectiveAgeGroup: FamilyAgeGroup =
      (!minorAllowed && (newMemberAgeGroup === "Child" || newMemberAgeGroup === "Infant")) ||
      (!seniorAllowed && newMemberAgeGroup === "Senior")
        ? "Adult"
        : newMemberAgeGroup;

    const check = validateHouseholdMemberInput({
      fullName: newMemberName,
      relationship: effectiveRel,
      ageGroup: effectiveAgeGroup,
      dob: newMemberDob || null,
      passportNumber: newMemberPassport || null,
      primaryName: customer?.fullName || null,
      existingMembers: familyMembers.map((m) => ({
        id: m.id,
        fullName: m.fullName,
        relationship: m.relation,
        isPrimarySelf: m.isPrimarySelf,
      })),
    });

    if (!check.ok) {
      setFamilyError(check.message);
      return;
    }

    setAddingMember(true);
    try {
      const res = await fetch("/api/customer/family-members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: check.sanitizedName,
          relation: check.relationshipKey,
          ageGroup: effectiveAgeGroup,
          dob: check.dob,
          dietaryOverride: newMemberDietary.trim() || undefined,
          mobilityNotes: newMemberMobility.trim() || undefined,
          passportNumber: check.passportNumber,
          passportExpiryDate: newMemberPassportExpiry || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setFamilyError(data.message || "Unable to add family member.");
        return;
      }
      if (Array.isArray(data.warnings) && data.warnings.length > 0) {
        setFamilyWarning(data.warnings.join(" "));
      }
      setNewMemberName("");
      setNewMemberDob("");
      setNewMemberDietary("");
      setNewMemberMobility("");
      setNewMemberPassport("");
      setNewMemberPassportExpiry("");
      await loadWorkspaceData();
    } finally {
      setAddingMember(false);
    }
  }

  async function handleDeleteFamilyMember(id: string) {
    await fetch(`/api/customer/family-members?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadWorkspaceData();
  }

  function toggleMemberForTrip(memberId: string) {
    setSelectedMemberIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  }

  function toggleWishlistForBoard(slug: string) {
    setSelectedWishlistSlugs((prev) => {
      if (prev.includes(slug)) return prev.filter((s) => s !== slug);
      if (prev.length >= 3) return prev;
      return [...prev, slug];
    });
  }

  async function handleCreateBoard(e: React.FormEvent) {
    e.preventDefault();
    setBoardFeedback(null);
    if (selectedWishlistSlugs.length < 2 || selectedWishlistSlugs.length > 3) {
      setBoardFeedback("Please select 2 or 3 saved destinations to create a board.");
      return;
    }
    setCreatingBoard(true);
    try {
      const items = wishlist
        .filter((w) => selectedWishlistSlugs.includes(w.destinationSlug))
        .map((w) => ({
          slug: w.destinationSlug,
          name: w.destinationName,
          regionLabel: w.regionLabel,
          imageUrl: w.imageUrl,
        }));

      const res = await fetch("/api/customer/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: boardTitle.trim() || "Family Trip Shortlist",
          items,
          selectedMemberIds,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setSelectedWishlistSlugs([]);
        setBoardFeedback("Family Decision Board created! Share the link below on WhatsApp.");
        setActiveTab("board");
        await loadWorkspaceData();
      } else {
        setBoardFeedback(data.message || "Unable to create board.");
      }
    } finally {
      setCreatingBoard(false);
    }
  }

  const raahiVisible = isRaahiPublicEnabled();
  const tabs: Array<{ id: WorkspaceTab; label: string; badge?: string }> = [
    { id: "profile", label: "Customer Preferences" },
    {
      id: "journeys",
      label: `My Journeys & Synopses (${wishlist.length + enquiries.length + (raahiVisible ? raahiPlans.length : 0)})`,
    },
    { id: "board", label: `Family Decision Board (${boards.length})` },
    ...(raahiVisible
      ? [
          { id: "planner" as WorkspaceTab, label: "Annual Planner" },
          { id: "membership" as WorkspaceTab, label: "Raahi Trip Pass & Compare Deals" },
        ]
      : []),
  ];

  return (
    <>
      <Header />
      <main className="min-h-[75vh] bg-[#FFFDFC] py-10 text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
        <Container variant="wide" className="px-4">
          {isLoading || !customer ? (
            <div className="rounded-2xl border border-[#2A211C]/10 p-10 text-center text-sm dark:border-white/10">
              Loading your travel workspace...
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

              {/* TAB 1: FAMILY PROFILE & NAMED FAMILY ROSTER */}
              {activeTab === "profile" && (
                <div className="space-y-6">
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
                      <div>
                        <label className="mb-1 block text-xs font-semibold">Preferred Stay Category</label>
                        <select
                          value={prefs.preferredStayCategory}
                          onChange={(e) =>
                            setPrefs({
                              ...prefs,
                              preferredStayCategory: e.target.value as CustomerFamilyPreferences["preferredStayCategory"],
                            })
                          }
                          className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161412]"
                        >
                          {STAY_CATEGORY_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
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
                      </div>
                    </div>
                  </form>

                  {/* Named Family Roster */}
                  <div className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412]">
                    <div className="mb-4">
                      <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                        Family &amp; Travel Roster
                      </h2>
                      <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
                        Add any number of family members. Your own name is selected by default on new trips—other members can be checked per trip.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 mb-5">
                      {familyMembers.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded-xl border border-[#e4d2b5] bg-[#FFFDFC] px-4 py-3 dark:border-white/10 dark:bg-white/5"
                        >
                          <div>
                            <p className="text-sm font-semibold">
                              {m.fullName}{" "}
                              {m.isPrimarySelf && (
                                <span className="ml-1 rounded-full bg-[#F5951C]/20 px-2 py-0.5 text-[10px] font-bold text-[#F36523]">
                                  Primary (Default)
                                </span>
                              )}
                            </p>
                            <p className="text-xs text-[#2A211C]/70 dark:text-white/65">
                              {m.relation} • {m.ageGroup}
                            </p>
                          </div>
                          {!m.isPrimarySelf && (
                            <button
                              type="button"
                              onClick={() => handleDeleteFamilyMember(m.id)}
                              className="text-xs text-red-600 hover:underline dark:text-red-400"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {familyError && (
                      <div className="mb-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-700 dark:text-rose-300">
                        ⚠️ {familyError}
                      </div>
                    )}
                    {familyWarning && (
                      <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-800 dark:text-amber-300">
                        ℹ️ {familyWarning}
                      </div>
                    )}
                    {(() => {
                      const hasActiveSpouse = familyMembers.some(
                        (m) => !m.isPrimarySelf && normalizeRelationshipKey(m.relation) === "spouse"
                      );
                      const effectiveRel =
                        hasActiveSpouse && normalizeRelationshipKey(newMemberRelation) === "spouse"
                          ? "child"
                          : newMemberRelation;
                      const relKey = normalizeRelationshipKey(effectiveRel);
                      const minorAllowed = isMinorAgeGroupAllowed(relKey);
                      const seniorAllowed = isSeniorAgeGroupAllowed(relKey);
                      const effectiveAgeGroup: FamilyAgeGroup =
                        (!minorAllowed && (newMemberAgeGroup === "Child" || newMemberAgeGroup === "Infant")) ||
                        (!seniorAllowed && newMemberAgeGroup === "Senior")
                          ? "Adult"
                          : newMemberAgeGroup;
                      return (
                        <form onSubmit={handleAddFamilyMember} className="space-y-3">
                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                            <input
                              type="text"
                              required
                              value={newMemberName}
                              onChange={(e) => setNewMemberName(e.target.value)}
                              placeholder="Full Name (as on Passport)"
                              className="rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                            />
                            <select
                              value={effectiveRel}
                              onChange={(e) => {
                                const nextRel = e.target.value;
                                const nextKey = normalizeRelationshipKey(nextRel);
                                setNewMemberRelation(nextRel);
                                if (
                                  (!isMinorAgeGroupAllowed(nextKey) &&
                                    (newMemberAgeGroup === "Child" || newMemberAgeGroup === "Infant")) ||
                                  (!isSeniorAgeGroupAllowed(nextKey) && newMemberAgeGroup === "Senior")
                                ) {
                                  setNewMemberAgeGroup("Adult");
                                }
                              }}
                              className="rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161412]"
                            >
                              {RELATIONSHIP_OPTIONS.map((opt) => (
                                <option
                                  key={opt.value}
                                  value={opt.value}
                                  disabled={opt.value === "spouse" && hasActiveSpouse}
                                >
                                  {opt.label}
                                  {opt.value === "spouse" && hasActiveSpouse ? " (Already added)" : ""}
                                </option>
                              ))}
                            </select>
                            <select
                              value={effectiveAgeGroup}
                              onChange={(e) => setNewMemberAgeGroup(e.target.value as FamilyAgeGroup)}
                              className="rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161412]"
                            >
                              <option value="Adult">Adult (12–59 yrs)</option>
                              <option value="Child" disabled={!minorAllowed} className={!minorAllowed ? "text-gray-400" : undefined}>
                                Child (2–11 yrs){!minorAllowed ? " (Not valid)" : ""}
                              </option>
                              <option value="Infant" disabled={!minorAllowed} className={!minorAllowed ? "text-gray-400" : undefined}>
                                Infant (Under 2 yrs){!minorAllowed ? " (Not valid)" : ""}
                              </option>
                              <option value="Senior" disabled={!seniorAllowed} className={!seniorAllowed ? "text-gray-400" : undefined}>
                                Senior (60+ yrs){!seniorAllowed ? " (Not valid)" : ""}
                              </option>
                            </select>
                            <button
                              type="submit"
                              disabled={addingMember}
                              className="rounded-full bg-[#280336] px-4 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#4A2062] disabled:opacity-50 dark:bg-[#F5951C] dark:text-[#0E0D0C]"
                            >
                              {addingMember ? "Adding..." : "+ Add Member"}
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
                            <input
                              type="date"
                              value={newMemberDob}
                              onChange={(e) => setNewMemberDob(e.target.value)}
                              title="Date of Birth (optional)"
                              className="rounded-lg border border-[#2A211C]/20 bg-white px-3 py-1.5 text-xs dark:border-white/15 dark:bg-white/5"
                            />
                            <input
                              type="text"
                              value={newMemberPassport}
                              onChange={(e) => setNewMemberPassport(e.target.value.toUpperCase())}
                              placeholder="Passport # (optional)"
                              className="rounded-lg border border-[#2A211C]/20 bg-white px-3 py-1.5 text-xs uppercase dark:border-white/15 dark:bg-white/5"
                            />
                            <input
                              type="text"
                              value={newMemberDietary}
                              onChange={(e) => setNewMemberDietary(e.target.value)}
                              placeholder="Dietary override (e.g. Jain)"
                              className="rounded-lg border border-[#2A211C]/20 bg-white px-3 py-1.5 text-xs dark:border-white/15 dark:bg-white/5"
                            />
                            <input
                              type="text"
                              value={newMemberMobility}
                              onChange={(e) => setNewMemberMobility(e.target.value)}
                              placeholder="Mobility notes (optional)"
                              className="rounded-lg border border-[#2A211C]/20 bg-white px-3 py-1.5 text-xs dark:border-white/15 dark:bg-white/5"
                            />
                          </div>
                          {hasActiveSpouse && (
                            <p className="text-[11px] text-[#5B3712]/80 dark:text-white/60">
                              Spouse / Partner already added — remove or edit existing entry to update.
                            </p>
                          )}
                        </form>
                      );
                    })()}
                    <p className="mt-2.5 text-[11px] leading-relaxed text-[#5B3712]/85 dark:text-white/65">
                      Enter full name exactly as printed on the Passport (Given Name + Surname) to avoid airline name-change penalties. Age guide: Under 5 yrs usually stays complimentary at hotels; 6–11 yrs is treated as Child (with or without extra bed, based on hotel policy &amp; your preference); 12+ yrs is Adult for flights &amp; domestic hotels (select international hotels treat 10+ yrs as Adult).
                    </p>
                  </div>
                  <DocumentVaultSection />

                  {/* R171-01: Client Account Closure & Data Deletion Request Flow */}
                  <div className="rounded-2xl border border-[#e4d2b5] bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412]">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        <h2 className="font-[family-name:var(--font-editorial)] text-lg font-bold text-[#2A211C] dark:text-white">
                          Account Closure &amp; Data Privacy
                        </h2>
                        <p className="mt-1 text-xs text-[#6B5F57] dark:text-white/70">
                          Need to close your Search My Vacation account? Submit a formal closure request for administrator review, or delete uploaded ID documents directly in your Document Vault above.
                        </p>
                      </div>
                      {deletionStatus === "pending" ? (
                        <button
                          type="button"
                          disabled={deletionLoading}
                          onClick={async () => {
                            setDeletionLoading(true);
                            setDeletionNotice(null);
                            try {
                              const res = await fetch("/api/customer/account-deletion", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ action: "revoke" }),
                              });
                              const data = await res.json();
                              if (res.ok && data.ok) {
                                setDeletionStatus(data.accountDeletionStatus || "revoked");
                                setDeletionRequestedAt(null);
                                setDeletionNotice(data.message);
                              }
                            } finally {
                              setDeletionLoading(false);
                            }
                          }}
                          className="shrink-0 rounded-full border border-[#F36523] bg-white px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#F36523] transition hover:bg-[#F36523] hover:text-white disabled:opacity-50"
                        >
                          {deletionLoading ? "Revoking..." : "Revoke Deletion Request"}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setDeletionNotice(null);
                            setShowDeletionModal(true);
                          }}
                          className="shrink-0 rounded-full border border-red-300 bg-red-50 px-5 py-2 text-xs font-bold uppercase tracking-wider text-red-800 transition hover:bg-red-100"
                        >
                          Request Account Closure &amp; Data Deletion
                        </button>
                      )}
                    </div>

                    {deletionStatus === "pending" && (
                      <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                        <strong>Account Closure Pending Review:</strong> Requested
                        {deletionRequestedAt ? ` on ${deletionRequestedAt.slice(0, 10)}` : ""}. An SMV administrator will review your active trips and statutory financial records and action your request within <strong>7 business days</strong>. You cannot submit a duplicate request while this is pending, or you may click <strong>Revoke Deletion Request</strong> above.
                      </div>
                    )}

                    {deletionNotice && (
                      <div role="status" className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800">
                        {deletionNotice}
                      </div>
                    )}
                  </div>

                  {showDeletionModal && (
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-labelledby="account-deletion-modal-title"
                      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
                    >
                      <div className="w-full max-w-lg rounded-2xl border border-[#e4d2b5] bg-[#FAF7F1] p-6 shadow-xl text-[#2A211C]">
                        <h3 id="account-deletion-modal-title" className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                          Confirm Account Closure &amp; Data Deletion Request
                        </h3>
                        <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-5 text-[#4A413B]">
                          <li>
                            An SMV administrator will review active trips and financial records (such as Sales Orders, Invoices, and Indian GST statutory retention) and process account closure within <strong>7 business days</strong>.
                          </li>
                          <li>
                            Any uploaded identity documents (Passports, Aadhaar, etc.) can be deleted immediately by you inside your <strong>Document Vault</strong> above.
                          </li>
                          <li>
                            While your request is pending, you may revoke it at any time from your Profile page.
                          </li>
                        </ul>
                        <label className="mt-4 block text-xs font-semibold">
                          Optional reason
                          <textarea
                            maxLength={300}
                            value={deletionReason}
                            onChange={(e) => setDeletionReason(e.target.value)}
                            placeholder="Let us know why you are closing your account (optional)..."
                            className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3 py-2 text-xs font-normal"
                          />
                        </label>
                        <div className="mt-5 flex flex-wrap justify-end gap-3">
                          <button
                            type="button"
                            onClick={() => setShowDeletionModal(false)}
                            className="rounded-full border border-[#d8c4a7] bg-white px-4 py-2 text-xs font-bold text-[#2A211C]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={deletionLoading}
                            onClick={async () => {
                              setDeletionLoading(true);
                              try {
                                const res = await fetch("/api/customer/account-deletion", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "request", reason: deletionReason }),
                                });
                                const data = await res.json();
                                if (res.ok && data.ok) {
                                  setDeletionStatus("pending");
                                  setDeletionRequestedAt(data.accountDeletionRequestedAt || new Date().toISOString());
                                  setDeletionNotice(data.message);
                                  setShowDeletionModal(false);
                                  setDeletionReason("");
                                }
                              } finally {
                                setDeletionLoading(false);
                              }
                            }}
                            className="rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#d95317] disabled:opacity-50"
                          >
                            {deletionLoading ? "Submitting..." : "Submit Closure Request"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: MY JOURNEYS, WISHLIST & ENQUIRIES */}
              {activeTab === "journeys" && (
                <div className="space-y-8">
                  {/* Wishlist */}
                  <div className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412]">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-5">
                      <div>
                        <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                          Saved Destinations ({wishlist.length})
                        </h2>
                        <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
                          Heart destinations while browsing, or select 2–3 saved places to start a Family Decision Board.
                        </p>
                      </div>
                      <Link
                        href="/destinations"
                        className="rounded-full border border-[#F5951C] px-4 py-2 text-xs font-semibold text-[#F36523] hover:bg-[#F5951C] hover:text-[#0E0D0C]"
                      >
                        Browse Destinations →
                      </Link>
                    </div>

                    {wishlist.length === 0 ? (
                      <p className="text-sm text-[#2A211C]/70 dark:text-white/70">
                        You haven&apos;t saved any destinations yet. Tap the heart icon on any destination card to save it here.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {wishlist.map((item) => {
                          const checked = selectedWishlistSlugs.includes(item.destinationSlug);
                          return (
                            <div
                              key={item.destinationSlug}
                              className={`flex flex-col overflow-hidden rounded-xl border transition ${
                                checked
                                  ? "border-[#F36523] ring-1 ring-[#F36523]"
                                  : "border-[#e4d2b5] dark:border-white/10"
                              }`}
                            >
                              {item.imageUrl && (
                                <img
                                  src={item.imageUrl}
                                  alt={item.destinationName}
                                  className="h-36 w-full object-cover"
                                />
                              )}
                              <div className="flex flex-1 flex-col p-4">
                                <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5951C]">
                                  {item.regionLabel || "Destination"}
                                </p>
                                <h3 className="mt-1 font-[family-name:var(--font-editorial)] text-lg font-bold">
                                  {item.destinationName}
                                </h3>
                                <div className="mt-4 flex items-center justify-between gap-2 pt-2 border-t border-[#e4d2b5]/60 dark:border-white/10">
                                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleWishlistForBoard(item.destinationSlug)}
                                      className="accent-[#F36523]"
                                    />
                                    <span>Shortlist for Board</span>
                                  </label>
                                  <button
                                    type="button"
                                    onClick={() => toggleWishlist(item)}
                                    className="text-xs text-red-600 hover:underline dark:text-red-400"
                                  >
                                    Remove
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Saved Raahi TripFit Plans (MH-07 gated) */}
                  {raahiVisible && (
                  <div className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412]">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
                      <div>
                        <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                          Saved Raahi Plans ({raahiPlans.length})
                        </h2>
                        <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
                          Mood-first destination matches saved from Raahi.
                        </p>
                      </div>
                      <Link
                        href="/plan"
                        className="rounded-full bg-[#F5951C] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#0E0D0C]"
                      >
                        Explore with Raahi →
                      </Link>
                    </div>
                    {raahiPlans.length === 0 ? (
                      <p className="text-sm text-[#2A211C]/70 dark:text-white/70">
                        No saved Raahi plans yet. Use Raahi from the top menu to discover destinations matched to your mood and family pace.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                        {raahiPlans.map((p) => (
                          <div
                            key={p.id}
                            className="rounded-xl border border-[#e4d2b5] bg-[#FFFDFC] p-4 dark:border-white/10 dark:bg-white/5"
                          >
                            <h3 className="font-[family-name:var(--font-editorial)] text-lg font-bold">
                              {p.title}
                            </h3>
                            <p className="mt-1 text-xs text-[#2A211C]/70 dark:text-white/70">
                              From {p.departure_city} • {p.travel_month} • {p.nights} Nights
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  )}

                  {/* Past Enquiries & Synopses */}
                  <div className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                        Saved Enquiries &amp; Journey Synopses ({enquiries.length})
                      </h2>
                      <Link
                        href="/my-journeys/profile#household"
                        className="text-xs font-bold text-[#F36523] hover:underline"
                      >
                        Manage Co-Travellers (in Profile) →
                      </Link>
                    </div>
                    {enquiries.length === 0 ? (
                      <div className="mt-4 flex flex-col items-start gap-3">
                        <p className="text-sm text-[#2A211C]/70 dark:text-white/70">
                          No submitted Journey Passports or trips matched your verified email/mobile yet.
                        </p>
                        <Link
                          href="/journey-passport"
                          className="rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white"
                        >
                          Start a Journey Passport
                        </Link>
                      </div>
                    ) : (
                      <div className="mt-4 grid grid-cols-1 gap-4">
                        {enquiries.map((enq) => (
                          <div
                            key={enq.id}
                            className="rounded-xl border border-[#e4d2b5] bg-[#FFFDFC] p-5 dark:border-white/10 dark:bg-white/5 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-[#F36523]">{enq.referenceId}</span>
                              <span className="rounded-full bg-[#280336] px-2.5 py-0.5 text-[10px] font-semibold text-white dark:bg-[#F5951C] dark:text-[#0E0D0C]">
                                {enq.stage}
                              </span>
                            </div>
                            <h3 className="font-[family-name:var(--font-editorial)] text-lg font-bold">
                              {enq.destination}
                            </h3>
                            <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
                              {enq.partySummary}
                              {enq.nights ? ` • ${enq.nights} Nights` : ""}
                              {enq.travelMonth ? ` • ${enq.travelMonth}` : ""}
                            </p>

                            {/* R162-04: < 6 months international passport alert */}
                            {enq.passportAlerts && enq.passportAlerts.length > 0 && (
                              <div className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                                <strong>Passport Validity Alert:</strong>{" "}
                                {enq.passportAlerts
                                  .map((a) => `${a.memberName} (expires ${a.expiryDate})`)
                                  .join(", ")}{" "}
                                — international travel typically requires 6+ months validity.
                              </div>
                            )}

                            {/* CRM-17-04: Auto-Synced Branded SMV PDF Itineraries */}
                            {enq.brandedPdfs && enq.brandedPdfs.length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                {enq.brandedPdfs.map((pdf) => (
                                  <a
                                    key={pdf.id}
                                    href={pdf.downloadUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 rounded-full bg-[#F36523] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#d95317] transition"
                                  >
                                    Download Branded Itinerary ({pdf.fileName})
                                  </a>
                                ))}
                              </div>
                            )}

                            {/* CRM-17-04: Personal Payment Summary */}
                            {enq.paymentSummary && (
                              <div className="grid grid-cols-3 gap-2 rounded-lg border border-[#e4d2b5]/70 bg-white p-3 text-xs dark:border-white/10 dark:bg-black/20">
                                <div>
                                  <span className="block text-[10px] uppercase text-[#2A211C]/60 dark:text-white/60">Total Quote</span>
                                  <strong className="text-sm">₹{enq.paymentSummary.totalQuote.toLocaleString("en-IN")}</strong>
                                </div>
                                <div>
                                  <span className="block text-[10px] uppercase text-[#2A211C]/60 dark:text-white/60">Amount Paid</span>
                                  <strong className="text-sm text-emerald-700 dark:text-emerald-400">
                                    ₹{enq.paymentSummary.amountPaid.toLocaleString("en-IN")}
                                  </strong>
                                </div>
                                <div>
                                  <span className="block text-[10px] uppercase text-[#2A211C]/60 dark:text-white/60">Balance Due</span>
                                  <strong className="text-sm text-amber-700 dark:text-amber-300">
                                    ₹{enq.paymentSummary.balanceDue.toLocaleString("en-IN")}
                                  </strong>
                                </div>
                              </div>
                            )}

                            {/* CRM-17-04: White-Labeled Confirmed Vouchers */}
                            {enq.vouchers && enq.vouchers.length > 0 && (
                              <div className="space-y-1.5 pt-1">
                                <p className="text-[11px] font-bold uppercase tracking-wider text-[#2A211C]/70 dark:text-white/70">
                                  Confirmed Arrangements &amp; Vouchers
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {enq.vouchers.map((v) =>
                                    v.downloadUrl ? (
                                      <a
                                        key={v.id}
                                        href={v.downloadUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200"
                                      >
                                        {v.title}
                                      </a>
                                    ) : (
                                      <span
                                        key={v.id}
                                        className="rounded-lg border border-[#e4d2b5] bg-white px-2.5 py-1 text-[11px] font-medium dark:border-white/10 dark:bg-white/5"
                                      >
                                        {v.title}
                                        {v.confirmationRef ? ` (${v.confirmationRef})` : ""}
                                      </span>
                                    )
                                  )}
                                </div>
                              </div>
                            )}

                            {/* ACCT-05: Interactive Day-by-Day Visual Itinerary & Two-Bucket Cost */}
                            {enq.interactiveItinerary && (
                              <details className="rounded-lg border border-[#e4d2b5] bg-white p-3 text-xs dark:border-white/10 dark:bg-black/20">
                                <summary className="cursor-pointer font-bold text-[#1E3A5F] dark:text-[#F5951C]">
                                  View Interactive Route Timeline ({enq.interactiveItinerary.days.length} Days)
                                </summary>
                                <div className="mt-3 space-y-3">
                                  <p className="text-[#2A211C]/80 dark:text-white/80">
                                    {enq.interactiveItinerary.summary}
                                  </p>
                                  {enq.interactiveItinerary.twoBucketCost && (
                                    <div className="rounded-lg border border-dashed border-[#e4d2b5] p-2.5 dark:border-white/15 space-y-1">
                                      <p className="font-bold">
                                        All-In Curated Land Journey:{" "}
                                        {enq.interactiveItinerary.twoBucketCost.allInLandTotal
                                          ? `₹${enq.interactiveItinerary.twoBucketCost.allInLandTotal.toLocaleString("en-IN")}`
                                          : "Shared on Quotation"}
                                      </p>
                                      <p className="text-[11px] text-[#2A211C]/70 dark:text-white/70">
                                        Indicative Flights / Train: {enq.interactiveItinerary.twoBucketCost.indicativeFlightsLabel}
                                      </p>
                                    </div>
                                  )}
                                  <div className="space-y-2 border-l-2 border-[#F5951C] pl-3">
                                    {enq.interactiveItinerary.days.map((d) => (
                                      <div key={d.dayNumber} className="space-y-0.5">
                                        <div className="flex flex-wrap items-center gap-2 font-bold">
                                          <span>Day {d.dayNumber}: {d.title}</span>
                                          {d.stayTier && (
                                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-800">
                                              {d.stayTier}
                                            </span>
                                          )}
                                          {d.pacing && (
                                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] text-slate-700 dark:bg-white/10 dark:text-white/80">
                                              {d.pacing}
                                            </span>
                                          )}
                                        </div>
                                        {d.highlights.length > 0 && (
                                          <ul className="list-disc pl-4 text-[11px] text-[#2A211C]/75 dark:text-white/75">
                                            {d.highlights.map((h, i) => (
                                              <li key={i}>{h}</li>
                                            ))}
                                          </ul>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              </details>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: FAMILY DECISION BOARD */}
              {activeTab === "board" && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleCreateBoard}
                    className="rounded-2xl border border-[#2A211C]/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412] space-y-5"
                  >
                    <div>
                      <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                        Create Collaborative Family Decision Board
                      </h2>
                      <p className="text-xs text-[#2A211C]/70 dark:text-white/70">
                        Select 2–3 saved destinations and check who is travelling on this trip. Your name is checked by default.
                      </p>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-semibold">Board Title</label>
                      <input
                        type="text"
                        required
                        value={boardTitle}
                        onChange={(e) => setBoardTitle(e.target.value)}
                        className="w-full max-w-md rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                      />
                    </div>

                    {/* Per-Trip Family Member Checkboxes */}
                    <div>
                      <p className="mb-2 text-xs font-semibold">Who is travelling on this trip?</p>
                      <div className="flex flex-wrap gap-2">
                        {familyMembers.map((m) => {
                          const checked = selectedMemberIds.includes(m.id);
                          return (
                            <label
                              key={m.id}
                              className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition ${
                                checked
                                  ? "border-[#F36523] bg-[#F36523]/10 text-[#F36523] font-semibold"
                                  : "border-[#2A211C]/15 dark:border-white/15"
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleMemberForTrip(m.id)}
                                className="accent-[#F36523]"
                              />
                              <span>
                                {m.fullName} ({m.relation})
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* Destination Shortlist Selection (2-3) */}
                    <div>
                      <p className="mb-2 text-xs font-semibold">
                        Pick 2–3 Saved Destinations ({selectedWishlistSlugs.length}/3 selected)
                      </p>
                      {wishlist.length < 2 ? (
                        <p className="text-xs text-[#5B3712] dark:text-white/70">
                          Save at least 2 destinations on the{" "}
                          <Link href="/destinations" className="text-[#F36523] underline">
                            Destinations page
                          </Link>{" "}
                          first.
                        </p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {wishlist.map((w) => {
                            const checked = selectedWishlistSlugs.includes(w.destinationSlug);
                            return (
                              <label
                                key={w.destinationSlug}
                                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium cursor-pointer transition ${
                                  checked
                                    ? "border-[#280336] bg-[#280336] text-white dark:border-[#F5951C] dark:bg-[#F5951C] dark:text-[#0E0D0C]"
                                    : "border-[#2A211C]/15 dark:border-white/15"
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleWishlistForBoard(w.destinationSlug)}
                                  className="accent-[#F36523]"
                                />
                                <span>{w.destinationName}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {boardFeedback && (
                      <p className="text-xs font-semibold text-[#F36523]">{boardFeedback}</p>
                    )}

                    <button
                      type="submit"
                      disabled={creatingBoard || selectedWishlistSlugs.length < 2}
                      className="rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027] disabled:opacity-50"
                    >
                      {creatingBoard ? "Creating..." : "Create Shareable Board"}
                    </button>
                  </form>

                  {/* Existing Boards */}
                  {boards.length > 0 && (
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      {boards.map((b) => {
                        const shareUrl =
                          typeof window !== "undefined"
                            ? `${window.location.origin}/board/${b.shareToken}`
                            : `/board/${b.shareToken}`;
                        const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
                          `Help us pick our next family vacation! Vote on "${b.title}" here: ${shareUrl}`
                        )}`;
                        const totalVotes = b.votes?.length || 0;

                        return (
                          <div
                            key={b.id}
                            className="rounded-2xl border border-[#e4d2b5] bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#161412] space-y-3"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <h3 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                                  {b.title}
                                </h3>
                                <p className="text-xs text-[#2A211C]/70 dark:text-white/65">
                                  {b.items.map((i) => i.name).join(" • ")} • {totalVotes} votes
                                </p>
                              </div>
                              <Link
                                href={`/board/${b.shareToken}`}
                                className="rounded-full border border-[#F5951C] px-3 py-1 text-xs font-semibold text-[#F36523]"
                              >
                                Open Board
                              </Link>
                            </div>

                            <div className="flex flex-wrap gap-2 pt-2 border-t border-[#e4d2b5]/50 dark:border-white/10">
                              <a
                                href={whatsappUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-full bg-[#16A34A] px-4 py-1.5 text-xs font-bold text-white"
                              >
                                Share on WhatsApp
                              </a>
                              <button
                                type="button"
                                onClick={() => navigator.clipboard?.writeText(shareUrl)}
                                className="rounded-full border border-[#2A211C]/20 px-4 py-1.5 text-xs font-semibold dark:border-white/20"
                              >
                                Copy Link
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === "planner" && <AnnualPlannerTab familyMembers={familyMembers} />}
              {activeTab === "membership" && <MembershipTab />}
            </div>
          )}
        </Container>
      </main>
      <PublicFooter />
    </>
  );
}
