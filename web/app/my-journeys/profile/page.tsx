"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import { useCustomerAuth } from "@/context/CustomerAuthContext";
import type { StayCategoryOption } from "@/lib/customer-auth/types";
import { DocumentVaultSection } from "@/components/customer/DocumentVaultSection";
import type { FamilyAgeGroup, FamilyMemberRecord } from "@/lib/customer-journeys/types";
import {
  RELATIONSHIP_OPTIONS,
  isMinorAgeGroupAllowed,
  isSeniorAgeGroupAllowed,
  normalizeRelationshipKey,
  validateHouseholdMemberInput,
} from "@/lib/validations/household";

const STAY_OPTIONS: StayCategoryOption[] = [
  "Budget / Value Stays",
  "3-Star Comfort",
  "4-Star Premier",
  "5-Star Signature",
  "Boutique / Heritage Retreats",
];

export default function ClientProfilePage() {
  const router = useRouter();
  const { customer, pendingMobileVerification, preferences, isLoading, refreshSession } = useCustomerAuth();

  const [fullName, setFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [gender, setGender] = useState("");
  const [cityOfResidence, setCityOfResidence] = useState("");
  const [stateOfResidence, setStateOfResidence] = useState("");
  const [preferredDepartureCity, setPreferredDepartureCity] = useState("");
  const [preferredStayCategory, setPreferredStayCategory] = useState<StayCategoryOption>("4-Star Premier");
  const [pacePreference, setPacePreference] = useState("Balanced");
  const [dietaryNotes, setDietaryNotes] = useState("");
  const [mobilityNotes, setMobilityNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Read-only identifier change request modal
  const [changeModalField, setChangeModalField] = useState<"email" | "mobile" | null>(null);
  const [requestedValue, setRequestedValue] = useState("");
  const [changeReason, setChangeReason] = useState("");
  const [changeSubmitting, setChangeSubmitting] = useState(false);
  const [pendingChanges, setPendingChanges] = useState<Array<{ id: string; field_type: string; requested_value: string }>>([]);
  const [changeNotice, setChangeNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [changeModalError, setChangeModalError] = useState<string | null>(null);

  // Household & Co-Travellers (R1.6.2 / R1.6.3)
  const [familyMembers, setFamilyMembers] = useState<FamilyMemberRecord[]>([]);
  const [newMemberName, setNewMemberName] = useState("");
  const [newMemberRelation, setNewMemberRelation] = useState("spouse");
  const [newMemberAgeGroup, setNewMemberAgeGroup] = useState<FamilyAgeGroup>("Adult");
  const [newMemberDob, setNewMemberDob] = useState("");
  const [newMemberDietary, setNewMemberDietary] = useState("");
  const [newMemberMobility, setNewMemberMobility] = useState("");
  const [familyError, setFamilyError] = useState<string | null>(null);
  const [addingMember, setAddingMember] = useState(false);

  // Account Closure & Data Deletion (R1711-09)
  const [deletionStatus, setDeletionStatus] = useState<string>("none");
  const [deletionRequestedAt, setDeletionRequestedAt] = useState<string | null>(null);
  const [showDeletionModal, setShowDeletionModal] = useState(false);
  const [deletionReason, setDeletionReason] = useState("");
  const [deletionLoading, setDeletionLoading] = useState(false);
  const [deletionNotice, setDeletionNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isLoading && pendingMobileVerification && !customer) {
      router.replace("/login?tab=complete_mobile");
    }
  }, [isLoading, pendingMobileVerification, customer, router]);

  useEffect(() => {
    if (!customer) return;
    setFullName(customer.fullName || "");
    setDateOfBirth(customer.dateOfBirth || "");
    setGender(customer.gender || "");
    setCityOfResidence(customer.cityOfResidence || "");
    setStateOfResidence(customer.stateOfResidence || "");
    setPreferredDepartureCity(customer.preferredDepartureCity || "");
  }, [customer]);

  useEffect(() => {
    if (!preferences) return;
    setPreferredStayCategory(preferences.preferredStayCategory || "4-Star Premier");
    setPacePreference(preferences.pacePreference || "Balanced");
    setDietaryNotes(preferences.dietaryNotes || "");
    setMobilityNotes(preferences.mobilityAccessibilityNotes || "");
  }, [preferences]);

  const loadProfileAux = useCallback(async () => {
    if (!customer) return;
    const [membersRes, chgRes, delRes] = await Promise.all([
      fetch("/api/customer/family-members", { cache: "no-store" }),
      fetch("/api/customer/profile/change-request", { cache: "no-store" }),
      fetch("/api/customer/account-deletion", { cache: "no-store" }),
    ]);
    if (membersRes.ok) {
      const mData = await membersRes.json();
      setFamilyMembers(Array.isArray(mData.members) ? mData.members : []);
    }
    if (chgRes.ok) {
      const cData = await chgRes.json();
      setPendingChanges(Array.isArray(cData.pendingRequests) ? cData.pendingRequests : []);
    }
    if (delRes.ok) {
      const dData = await delRes.json();
      setDeletionStatus(dData.accountDeletionStatus || "none");
      setDeletionRequestedAt(dData.accountDeletionRequestedAt || null);
    }
  }, [customer]);

  useEffect(() => {
    loadProfileAux();
  }, [loadProfileAux]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);
    try {
      const res = await fetch("/api/customer/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          dateOfBirth: dateOfBirth || null,
          gender: gender || null,
          cityOfResidence: cityOfResidence || null,
          stateOfResidence: stateOfResidence || null,
          preferredDepartureCity: preferredDepartureCity || null,
          preferences: {
            ...(preferences || {}),
            preferredStayCategory,
            pacePreference,
            dietaryNotes,
            mobilityAccessibilityNotes: mobilityNotes,
          },
        }),
      });
      if (!res.ok) {
        setSaveNotice({ type: "err", text: "Unable to save profile right now." });
        return;
      }
      await refreshSession();
      setSaveNotice({ type: "ok", text: "Profile & travel preferences saved and synced to your SMV record." });
    } catch {
      setSaveNotice({ type: "err", text: "Network error saving profile." });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    setFamilyError(null);
    const check = validateHouseholdMemberInput({
      fullName: newMemberName,
      relationship: newMemberRelation,
      ageGroup: newMemberAgeGroup,
      dob: newMemberDob || null,
      existingMembers: familyMembers.map((m) => ({
        id: m.id,
        fullName: m.fullName,
        relationship: m.relation,
        isPrimarySelf: m.isPrimarySelf,
      })),
    });
    if (!check.ok) {
      setFamilyError(check.message || "Invalid household member details.");
      return;
    }
    setAddingMember(true);
    try {
      const res = await fetch("/api/customer/family-members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: newMemberName.trim(),
          relation: newMemberRelation,
          ageGroup: newMemberAgeGroup,
          dateOfBirth: newMemberDob || null,
          dietaryNotes: newMemberDietary || null,
          mobilityNotes: newMemberMobility || null,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFamilyError(data.message || "Unable to add co-traveller.");
        return;
      }
      setNewMemberName("");
      setNewMemberDob("");
      setNewMemberDietary("");
      setNewMemberMobility("");
      await loadProfileAux();
    } finally {
      setAddingMember(false);
    }
  }

  async function handleRemoveMember(id: string) {
    await fetch(`/api/customer/family-members?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    await loadProfileAux();
  }

  async function handleSubmitChangeRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!changeModalField || !requestedValue.trim() || !customer) return;
    setChangeModalError(null);
    const trimmedVal = requestedValue.trim();
    if (changeModalField === "email" && trimmedVal.toLowerCase() === (customer.email || "").trim().toLowerCase()) {
      setChangeModalError("The new email matches your current registered email. Please enter a different email address.");
      return;
    }
    if (
      changeModalField === "mobile" &&
      trimmedVal.replace(/\D/g, "").slice(-10) === (customer.mobileE164 || "").replace(/\D/g, "").slice(-10)
    ) {
      setChangeModalError("The new mobile number matches your current verified mobile. Please enter a different number.");
      return;
    }

    setChangeSubmitting(true);
    setChangeNotice(null);
    try {
      const res = await fetch("/api/customer/profile/change-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fieldType: changeModalField,
          requestedValue: trimmedVal,
          reason: changeReason.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setChangeNotice({ type: "ok", text: data.message || "Change request submitted." });
        setChangeModalField(null);
        setRequestedValue("");
        setChangeReason("");
        await loadProfileAux();
      } else {
        setChangeModalError(data.message || "Unable to submit change request.");
      }
    } finally {
      setChangeSubmitting(false);
    }
  }

  const hasActiveSpouse = familyMembers.some(
    (m) => normalizeRelationshipKey(m.relation) === "spouse"
  );

  return (
    <div className="min-h-screen bg-[#FAF7F1] text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
      <Header />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-12 space-y-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e4d2b5] pb-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#F36523]">
              Client Workspace • {customer?.crmCustomerCode || "My Profile"}
            </p>
            <h1 className="mt-1 font-[family-name:var(--font-editorial)] text-3xl font-bold">
              My Profile &amp; Household
            </h1>
            <p className="mt-1 text-xs text-[#6B5F57] dark:text-white/70">
              Manage your verified contact identifiers, travel preferences, co-travellers, and privacy controls.
            </p>
          </div>
          <Link
            href="/my-journeys"
            className="rounded-full border border-[#d8c4a7] bg-white px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#2A211C] transition hover:border-[#F36523] hover:text-[#F36523] dark:border-white/20 dark:bg-[#161412] dark:text-[#F5EFEA]"
          >
            ← Back to My Journeys
          </Link>
        </div>

        {isLoading ? (
          <div className="rounded-2xl border border-[#e4d2b5] bg-white p-8 text-center text-sm text-[#6B5F57]">
            Loading your profile...
          </div>
        ) : !customer ? (
          <div className="rounded-2xl border border-[#e4d2b5] bg-white p-8 text-center text-[#2A211C] space-y-4 dark:border-white/10 dark:bg-[#161412] dark:text-[#F5EFEA]">
            <h2 className="font-[family-name:var(--font-editorial)] text-2xl font-bold">
              Sign in to view your profile
            </h2>
            <Link
              href="/login"
              className="inline-flex rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white"
            >
              Sign In
            </Link>
          </div>
        ) : (
          <>
            {/* 1. Read-Only Primary Identifiers with Request Change */}
            <section className="rounded-2xl border border-[#e4d2b5] bg-white p-6 text-[#2A211C] shadow-sm space-y-4 dark:border-white/10 dark:bg-[#161412] dark:text-[#F5EFEA]">
              <div>
                <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold text-[#2A211C] dark:text-white">
                  Verified Account Identifiers
                </h2>
                <p className="text-xs text-[#6B5F57] dark:text-white/75">
                  Your email and verified mobile link your bookings and Zoho Books invoices. Request an administrator update if either changes.
                </p>
              </div>
              {changeNotice && (
                <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-700/50 dark:bg-emerald-950/50 dark:text-emerald-200">
                  {changeNotice.text}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-4 flex items-center justify-between gap-3 dark:border-white/10 dark:bg-white/5">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#6B5F57] dark:text-white/65">
                      Registered Email (Read-Only)
                    </span>
                    <strong className="mt-0.5 block text-sm text-[#2A211C] dark:text-white">{customer.email || "—"}</strong>
                  </div>
                  {pendingChanges.some((c) => c.field_type === "email") ? (
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-[10px] font-bold text-amber-900">
                      Change Pending
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setChangeNotice(null);
                        setChangeModalError(null);
                        setRequestedValue("");
                        setChangeModalField("email");
                      }}
                      className="rounded-full border border-[#F36523] px-3.5 py-1.5 text-xs font-bold text-[#F36523] hover:bg-[#F36523] hover:text-white transition"
                    >
                      Request Change
                    </button>
                  )}
                </div>

                <div className="rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-4 flex items-center justify-between gap-3 dark:border-white/10 dark:bg-white/5">
                  <div>
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#6B5F57] dark:text-white/65">
                      Verified Mobile (Read-Only)
                    </span>
                    <strong className="mt-0.5 block text-sm text-[#2A211C] dark:text-white">{customer.mobileE164 || "—"}</strong>
                  </div>
                  {pendingChanges.some((c) => c.field_type === "mobile") ? (
                    <span className="rounded-full bg-amber-100 px-3 py-1 text-[10px] font-bold text-amber-900">
                      Change Pending
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setChangeNotice(null);
                        setChangeModalError(null);
                        setRequestedValue("");
                        setChangeModalField("mobile");
                      }}
                      className="rounded-full border border-[#F36523] px-3.5 py-1.5 text-xs font-bold text-[#F36523] hover:bg-[#F36523] hover:text-white transition"
                    >
                      Request Change
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* 2. Editable Demographics & Travel Preferences */}
            <form onSubmit={handleSaveProfile} className="rounded-2xl border border-[#e4d2b5] bg-white p-6 text-[#2A211C] shadow-sm space-y-5 dark:border-white/10 dark:bg-[#161412] dark:text-[#F5EFEA]">
              <div>
                <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold text-[#2A211C] dark:text-white">
                  Personal Demographics &amp; Travel Preferences
                </h2>
                <p className="text-xs text-[#6B5F57] dark:text-white/75">
                  Saved here so Journey Passport and your Travel Concierge can tailor departures and stays automatically.
                </p>
              </div>
              {saveNotice && (
                <div
                  role="status"
                  className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
                    saveNotice.type === "ok"
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-red-300 bg-red-50 text-red-800"
                  }`}
                >
                  {saveNotice.text}
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="text-xs font-semibold">
                  Full Name
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  />
                </label>
                <label className="text-xs font-semibold">
                  Date of Birth
                  <input
                    type="date"
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  />
                </label>
                <label className="text-xs font-semibold">
                  Gender
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  >
                    <option value="">Prefer not to say</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Non-binary">Non-binary</option>
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  City of Residence
                  <input
                    value={cityOfResidence}
                    onChange={(e) => setCityOfResidence(e.target.value)}
                    placeholder="e.g. Chennai, Bengaluru"
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  />
                </label>
                <label className="text-xs font-semibold">
                  State of Residence
                  <input
                    value={stateOfResidence}
                    onChange={(e) => setStateOfResidence(e.target.value)}
                    placeholder="e.g. Tamil Nadu, Karnataka"
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  />
                </label>
                <label className="text-xs font-semibold">
                  Preferred Departure City / Airport
                  <input
                    value={preferredDepartureCity}
                    onChange={(e) => setPreferredDepartureCity(e.target.value)}
                    placeholder="e.g. Chennai (MAA)"
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  />
                </label>
                <label className="text-xs font-semibold">
                  Preferred Stay Category
                  <select
                    value={preferredStayCategory}
                    onChange={(e) => setPreferredStayCategory(e.target.value as StayCategoryOption)}
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  >
                    {STAY_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-semibold">
                  Journey Pace Preference
                  <select
                    value={pacePreference}
                    onChange={(e) => setPacePreference(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  >
                    <option value="Slow & Immersive">Slow &amp; Immersive</option>
                    <option value="Balanced">Balanced</option>
                    <option value="Active Explorer">Active Explorer</option>
                  </select>
                </label>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-xs font-semibold">
                  Dietary Notes
                  <input
                    value={dietaryNotes}
                    onChange={(e) => setDietaryNotes(e.target.value)}
                    placeholder="e.g. Vegetarian, Jain, allergies"
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  />
                </label>
                <label className="text-xs font-semibold">
                  Mobility &amp; Accessibility Notes
                  <input
                    value={mobilityNotes}
                    onChange={(e) => setMobilityNotes(e.target.value)}
                    placeholder="e.g. Ground-floor room, wheelchair assist"
                    className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2.5 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#d95317] disabled:opacity-50"
              >
                {saving ? "Saving..." : "Save Profile & Preferences"}
              </button>
            </form>

            {/* 3. Household & Co-Travellers (Migrated from /my-journeys, preserving R1.6.2/R1.6.3) */}
            <section id="household" className="rounded-2xl border border-[#e4d2b5] bg-white p-6 shadow-sm space-y-4 dark:border-white/10 dark:bg-[#161412]">
              <div>
                <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
                  Household &amp; Co-Travellers
                </h2>
                <p className="text-xs text-[#6B5F57] dark:text-[#C8BCB2]">
                  Add family members and regular co-travellers here for quick selection on any journey.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {familyMembers.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] px-4 py-3 dark:border-white/10 dark:bg-[#1E1A17]"
                  >
                    <div>
                      <p className="text-sm font-semibold">
                        {m.fullName}{" "}
                        {m.isPrimarySelf && (
                          <span className="ml-1 rounded-full bg-[#F5951C]/20 px-2 py-0.5 text-[10px] font-bold text-[#F36523]">
                            Primary
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-[#6B5F57] dark:text-[#C8BCB2]">
                        {m.relation} • {m.ageGroup}
                      </p>
                    </div>
                    {!m.isPrimarySelf && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.id)}
                        className="text-xs font-semibold text-red-700 hover:underline dark:text-red-400"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {familyError && (
                <p role="alert" className="text-xs font-semibold text-red-700 dark:text-red-400">
                  {familyError}
                </p>
              )}
              {(() => {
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
                  <form onSubmit={handleAddMember} className="grid gap-3 sm:grid-cols-4 pt-2">
                    <input
                      type="text"
                      required
                      value={newMemberName}
                      onChange={(e) => setNewMemberName(e.target.value)}
                      placeholder="Full Name (as on Passport)"
                      className="rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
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
                      className="rounded-xl border border-[#d8c4a7] bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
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
                      className="rounded-xl border border-[#d8c4a7] bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
                    >
                      <option value="Adult">Adult (12–59 yrs)</option>
                      {minorAllowed && <option value="Child">Child (2–11 yrs)</option>}
                      {minorAllowed && <option value="Infant">Infant (&lt;2 yrs)</option>}
                      {seniorAllowed && <option value="Senior">Senior (60+ yrs)</option>}
                    </select>
                    <button
                      type="submit"
                      disabled={addingMember}
                      className="rounded-full bg-[#F5951C] px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#2A211C] hover:bg-[#e08515] disabled:opacity-50"
                    >
                      {addingMember ? "Adding..." : "+ Add Co-Traveller"}
                    </button>
                  </form>
                );
              })()}
            </section>

            {/* 4. Document Vault (CRM-17-12) */}
            <DocumentVaultSection />

            {/* 5. Account Closure & Data Deletion (R1711-09) */}
            <section className="rounded-2xl border border-[#e4d2b5] bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#161412]">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="font-[family-name:var(--font-editorial)] text-lg font-bold">
                    Account Closure &amp; Data Privacy
                  </h2>
                  <p className="mt-1 text-xs text-[#6B5F57] dark:text-[#C8BCB2]">
                    Need to close your Search My Vacation account? Submit a formal closure request for administrator review, or delete uploaded IDs directly in your Document Vault above.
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
                    className="shrink-0 rounded-full border border-[#F36523] bg-white px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#F36523] transition hover:bg-[#F36523] hover:text-white disabled:opacity-50 dark:bg-[#1E1A17]"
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
                    className="shrink-0 rounded-full border border-red-300 bg-red-50 px-5 py-2 text-xs font-bold uppercase tracking-wider text-red-800 transition hover:bg-red-100 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                  >
                    Request Account Closure &amp; Data Deletion
                  </button>
                )}
              </div>

              {deletionStatus === "pending" && (
                <div className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                  <strong>Account Closure Pending Review:</strong> Requested
                  {deletionRequestedAt ? ` on ${deletionRequestedAt.slice(0, 10)}` : ""}. An SMV administrator will review active trips and statutory financial records and action your request within <strong>7 business days</strong>.
                </div>
              )}

              {deletionNotice && (
                <div role="status" className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-200">
                  {deletionNotice}
                </div>
              )}
            </section>
          </>
        )}
      </main>
      <PublicFooter />

      {/* Change Identifier Modal */}
      {changeModalField && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSubmitChangeRequest} className="w-full max-w-md rounded-2xl border border-[#e4d2b5] bg-[#FAF7F1] p-6 shadow-xl space-y-4 dark:border-white/15 dark:bg-[#161412] dark:text-[#F5EFEA]">
            <h3 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
              Request {changeModalField === "email" ? "Email" : "Mobile Number"} Change
            </h3>
            <p className="text-xs text-[#6B5F57] dark:text-[#C8BCB2]">
              For booking &amp; Zoho Books invoice integrity, an administrator verifies identifier updates before applying them.
            </p>
            {changeModalError && (
              <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-800 dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-200">
                {changeModalError}
              </div>
            )}
            <label className="block text-xs font-semibold">
              New {changeModalField === "email" ? "Email Address" : "Mobile Number (with country code)"}
              <input
                required
                type={changeModalField === "email" ? "email" : "tel"}
                value={requestedValue}
                onChange={(e) => {
                  setRequestedValue(e.target.value);
                  if (changeModalError) setChangeModalError(null);
                }}
                className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2 text-sm font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
              />
            </label>
            <label className="block text-xs font-semibold">
              Reason (optional)
              <textarea
                maxLength={300}
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#d8c4a7] bg-white px-3.5 py-2 text-xs font-normal dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
              />
            </label>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setChangeModalField(null);
                  setChangeModalError(null);
                }}
                className="rounded-full border border-[#d8c4a7] bg-white px-4 py-2 text-xs font-bold dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={changeSubmitting}
                className="rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50"
              >
                {changeSubmitting ? "Submitting..." : "Submit Request"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Account Deletion Modal */}
      {showDeletionModal && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#e4d2b5] bg-[#FAF7F1] p-6 shadow-xl dark:border-white/15 dark:bg-[#161412] dark:text-[#F5EFEA]">
            <h3 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
              Confirm Account Closure &amp; Data Deletion Request
            </h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-xs leading-5 text-[#4A413B] dark:text-[#D5C9C0]">
              <li>
                An SMV administrator will review active trips and financial records (Sales Orders, Invoices, and Indian GST statutory retention) and process closure within <strong>7 business days</strong>.
              </li>
              <li>
                Uploaded identity documents (Passports, Aadhaar, etc.) can be deleted immediately inside your <strong>Document Vault</strong>.
              </li>
              <li>
                While pending, you may revoke your request at any time from My Profile.
              </li>
            </ul>
            <textarea
              maxLength={300}
              value={deletionReason}
              onChange={(e) => setDeletionReason(e.target.value)}
              placeholder="Optional reason..."
              className="mt-4 w-full rounded-xl border border-[#d8c4a7] bg-white px-3 py-2 text-xs dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
            />
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowDeletionModal(false)}
                className="rounded-full border border-[#d8c4a7] bg-white px-4 py-2 text-xs font-bold dark:border-white/15 dark:bg-[#1E1A17] dark:text-[#F5EFEA]"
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
                className="rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white disabled:opacity-50"
              >
                {deletionLoading ? "Submitting..." : "Submit Closure Request"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
