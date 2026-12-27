"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  ConfirmationGateItem,
  ReconciliationPreviewResponse,
} from "@/lib/portal/reconciliation-engine";

interface PortalSession {
  fullName: string;
  email: string;
  role: string;
}

type ReviewTab = "ready" | "needs_confirmation" | "site_only" | "unpaired_zoho";

export default function ReconciliationWizardPage() {
  const router = useRouter();
  const [session, setSession] = useState<PortalSession | null>(null);
  const [activeTab, setActiveTab] = useState<ReviewTab>("ready");
  const [loading, setLoading] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [preview, setPreview] = useState<ReconciliationPreviewResponse | null>(null);
  const [unlinkedWebhooks, setUnlinkedWebhooks] = useState<Array<Record<string, unknown>>>([]);
  const [confirmedMappings, setConfirmedMappings] = useState<Record<string, { targetTripKey: string }>>({});
  const [skippedUids, setSkippedUids] = useState<Set<string>>(new Set());
  const [includedSiteOnly, setIncludedSiteOnly] = useState<Set<string>>(new Set());
  const [selectedReadyKeys, setSelectedReadyKeys] = useState<Set<string>>(new Set());
  const [createDealsForUnpaired, setCreateDealsForUnpaired] = useState<Set<string>>(new Set());
  const [webhookTargets, setWebhookTargets] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/portal/auth/session", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((d) => {
        if (!active) return;
        if (!d?.ok || !d?.staff?.email) {
          localStorage.removeItem("smv_staff_session");
          router.replace("/portal/login");
          return;
        }
        setSession(d.staff as PortalSession);
      })
      .catch(() => {
        if (active) router.replace("/portal/login");
      });
    return () => {
      active = false;
    };
  }, [router]);

  const loadUnlinkedWebhooks = useCallback(async (email: string) => {
    const res = await fetch("/api/portal/reconciliation/unlinked", {
      headers: {},
      cache: "no-store",
    });
    if (res.ok) {
      const d = await res.json();
      setUnlinkedWebhooks(d.items || []);
    }
  }, []);

  useEffect(() => {
    if (session?.email) {
      loadUnlinkedWebhooks(session.email);
    }
  }, [session, loadUnlinkedWebhooks]);

  async function handleRunPreview(preserveNotice = false) {
    if (!session) return;
    setLoading(true);
    if (!preserveNotice) setNotice(null);
    try {
      const res = await fetch("/api/portal/reconciliation/preview", {
        method: "POST",
        headers: {},
      });
      const d = await res.json();
      if (!res.ok || !d.ok) {
        setNotice({ type: "err", text: d.message || "Preview failed." });
        return;
      }
      setPreview(d as ReconciliationPreviewResponse);
      setConfirmedMappings({});
      setSkippedUids(new Set());
      setIncludedSiteOnly(new Set());
      setSelectedReadyKeys(
        new Set(((d as ReconciliationPreviewResponse).readyToSync || []).map((t) => t.tripKey))
      );
      setCreateDealsForUnpaired(new Set());
      setWebhookTargets({});
      if ((d.needsConfirmation?.length ?? 0) > 0) {
        setActiveTab("needs_confirmation");
      }
      await loadUnlinkedWebhooks(session.email);
    } catch {
      setNotice({ type: "err", text: "Network error running reconciliation preview." });
    } finally {
      setLoading(false);
    }
  }

  const unresolvedNeedsConf = (preview?.needsConfirmation || []).filter(
    (item) => !skippedUids.has(item.uid) && !confirmedMappings[item.uid]?.targetTripKey
  );
  const mappedNeedsConfCount = (preview?.needsConfirmation || []).filter(
    (item) => !skippedUids.has(item.uid) && Boolean(confirmedMappings[item.uid]?.targetTripKey)
  ).length;
  const tab4ActionCount = (preview?.unpairedZohoDocs || []).filter(
    (doc) =>
      skippedUids.has(doc.uid) ||
      Boolean(confirmedMappings[doc.uid]?.targetTripKey) ||
      createDealsForUnpaired.has(doc.uid)
  ).length;

  async function handleCommit(autoSkipUnmappedTab2 = false) {
    if (!session || !preview) return;
    if (!autoSkipUnmappedTab2 && unresolvedNeedsConf.length > 0) return;

    const effectiveSkipped = new Set(skippedUids);
    if (autoSkipUnmappedTab2) {
      for (const item of preview.needsConfirmation || []) {
        if (!confirmedMappings[item.uid]?.targetTripKey) {
          effectiveSkipped.add(item.uid);
        }
      }
    }

    setCommitting(true);
    setNotice(null);
    try {
      const ignoredTab4Uids = (preview.unpairedZohoDocs || [])
        .filter((d) => skippedUids.has(d.uid))
        .map((d) => d.uid);

      const res = await fetch("/api/portal/reconciliation/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json",},
        body: JSON.stringify({
          readyToSync: (preview.readyToSync || []).filter((t) => selectedReadyKeys.has(t.tripKey)),
          needsConfirmation: preview.needsConfirmation,
          siteTripsWithoutZoho: preview.siteTripsWithoutZoho,
          unpairedZohoDocs: preview.unpairedZohoDocs,
          confirmedMappings,
          skippedUids: Array.from(effectiveSkipped),
          ignoredUids: ignoredTab4Uids,
          createDealsForUnpaired: Array.from(createDealsForUnpaired),
          includeSiteTripsWithoutZoho: Array.from(includedSiteOnly),
        }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) {
        setNotice({ type: "err", text: d.message || "Commit failed." });
        return;
      }
      setNotice({
        type: "ok",
        text: d.message || `Reconciled ${d.committedDeals?.length ?? 0} trips cleanly.`,
      });
      await handleRunPreview(true);
    } catch {
      setNotice({ type: "err", text: "Network error committing reconciliation." });
    } finally {
      setCommitting(false);
    }
  }

  if (!session) {
    return (
      <div className="min-h-screen bg-[#FAF7F1] flex items-center justify-center text-sm text-[#1F1A17]">
        Loading reconciliation workspace...
      </div>
    );
  }

  const isAdmin =
    session.role === "super_admin" ||
    session.role === "administrator" ||
    session.email.toLowerCase() === "vivek@searchmyvacation.com";

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#FAF7F1] flex flex-col items-center justify-center p-6 text-center text-[#1F1A17] space-y-4">
        <h1 className="text-xl font-bold">Access Restricted</h1>
        <p className="text-sm text-[#6B5F57]">
          Zoho &amp; Site Trip Reconciliation is restricted to Super Admin and Administrator roles.
        </p>
        <Link
          href="/portal/dashboard"
          className="rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white"
        >
          Return to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F1] text-[#1F1A17] font-sans pb-20">
      {/* Golden Horizon Header */}
      <header className="border-b border-[#E8DFD1] bg-white px-4 sm:px-8 py-4 sticky top-0 z-30 shadow-sm">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-[#F5951C]/20 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#B45309]">
                CRM-17-13 • Wave 1
              </span>
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-[#1F1A17]">
                Active Trip &amp; Zoho Books Reconciliation
              </h1>
            </div>
            <p className="text-xs text-[#6B5F57] mt-0.5">
              Dry-run pairing of confirmed website journeys with Zoho Books (QT → SO → INV, Bills BI → PO) &amp; human confirmation gates.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/portal/dashboard"
              className="rounded-full border border-[#D8CEBE] bg-white px-4 py-2 text-xs font-bold uppercase tracking-wider text-[#1F1A17] hover:border-[#F5951C] transition"
            >
              ← Dashboard
            </Link>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleRunPreview(false)}
              className="rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold uppercase tracking-wider text-white shadow hover:bg-[#d95317] transition disabled:opacity-50"
            >
              {loading ? "Scanning Zoho & Site..." : "Run Live Preview"}
            </button>
            <button
              type="button"
              disabled={!preview || committing || unresolvedNeedsConf.length > 0}
              onClick={() => handleCommit(false)}
              title={
                unresolvedNeedsConf.length > 0
                  ? "Confirm or skip all items in 'Needs Line-Item Confirmation' before committing"
                  : "Commit verified trips into CRM"
              }
              className="rounded-full bg-[#F5951C] px-5 py-2 text-xs font-bold uppercase tracking-wider text-[#1F1A17] shadow hover:bg-[#e08515] transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {committing ? "Committing..." : "Commit Reconciled Trips"}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 sm:px-8 pt-6 space-y-6">
        {notice && (
          <div
            className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
              notice.type === "ok"
                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                : "border-red-300 bg-red-50 text-red-800"
            }`}
          >
            {notice.text}
          </div>
        )}

        {preview?.dryRunZoho && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <strong>Zoho Books Dry-Run Mode:</strong> Zoho Books API credentials are not configured in this environment, so Zoho document fetching returned empty sets while website trip anchoring ran live.
          </div>
        )}

        {preview && preview.excludedVerificationTrips.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            <strong>Verification Account Excluded ({preview.excludedVerificationTrips.length}):</strong>{" "}
            Journeys tied to <code>aanandhkumar@gmail.com</code> are strictly excluded from CRM ingestion.
          </div>
        )}

        {/* KPI Cards */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {[
            { label: "Confirmed Site Trips", val: preview ? preview.kpis.confirmedSiteTripsFound : "—" },
            { label: "100% Auto-Matched", val: preview ? preview.kpis.autoMatchedCount : "—" },
            {
              label: "Needs Confirmation",
              val: preview ? unresolvedNeedsConf.length : "—",
              highlight: unresolvedNeedsConf.length > 0,
            },
            {
              label: "Open Receivables",
              val: preview ? `₹${preview.kpis.openReceivablesInr.toLocaleString("en-IN")}` : "—",
            },
            {
              label: "Open Vendor Payables",
              val: preview ? `₹${preview.kpis.openVendorPayablesInr.toLocaleString("en-IN")}` : "—",
            },
          ].map((k) => (
            <div
              key={k.label}
              className={`rounded-2xl border p-4 bg-white shadow-sm ${
                k.highlight ? "border-amber-400 bg-amber-50" : "border-[#E8DFD1]"
              }`}
            >
              <span className="block text-[10px] font-bold uppercase tracking-wider text-[#6B5F57]">
                {k.label}
              </span>
              <strong className="mt-1 block text-xl font-extrabold text-[#1F1A17]">{k.val}</strong>
            </div>
          ))}
        </div>

        {/* 4 Structured Review Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#E8DFD1] pb-3">
          {(
            [
              { id: "ready", label: `1. Ready to Sync (${preview?.readyToSync.length ?? 0})` },
              {
                id: "needs_confirmation",
                label: `2. Needs Line-Item Confirmation (${unresolvedNeedsConf.length})`,
                warn: unresolvedNeedsConf.length > 0,
              },
              { id: "site_only", label: `3. Site Trips Without Zoho (${preview?.siteTripsWithoutZoho.length ?? 0})` },
              {
                id: "unpaired_zoho",
                label: `4. Unpaired Zoho & Webhooks (${(preview?.unpairedZohoDocs.length ?? 0) + unlinkedWebhooks.length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                activeTab === tab.id
                  ? "bg-[#F36523] text-white shadow"
                  : "warn" in tab && tab.warn
                    ? "bg-amber-100 text-amber-900 border border-amber-300"
                    : "bg-white text-[#1F1A17] border border-[#E8DFD1] hover:border-[#F5951C]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab 1: Ready to Sync */}
        {activeTab === "ready" && (
          <div className="space-y-3">
            {!preview ? (
              <div className="rounded-2xl border border-dashed border-[#D8CEBE] bg-white p-12 text-center text-sm text-[#6B5F57]">
                Click <strong>Run Live Preview</strong> to inspect confirmed website trips and Zoho Books records.
              </div>
            ) : preview.readyToSync.length === 0 ? (
              <div className="rounded-2xl border border-[#E8DFD1] bg-white p-8 text-center text-sm text-[#6B5F57]">
                No 100% auto-matched trips found in this preview.
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8DFD1] bg-white px-4 py-2.5 text-xs text-[#4A413B]">
                  <span>
                    <strong>{selectedReadyKeys.size}</strong> of{" "}
                    <strong>{preview.readyToSync.length}</strong> matched trip(s) selected to sync into CRM.
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedReadyKeys.size === preview.readyToSync.length) {
                          setSelectedReadyKeys(new Set());
                        } else {
                          setSelectedReadyKeys(new Set(preview.readyToSync.map((t) => t.tripKey)));
                        }
                      }}
                      className="rounded-full border border-[#D8CEBE] bg-white px-3.5 py-1.5 font-bold text-[#1F1A17] hover:border-[#F5951C]"
                    >
                      {selectedReadyKeys.size === preview.readyToSync.length ? "Deselect All" : "Select All"}
                    </button>
                    {selectedReadyKeys.size > 0 && (
                      <button
                        type="button"
                        disabled={committing || unresolvedNeedsConf.length > 0}
                        onClick={() => handleCommit(false)}
                        title={
                          unresolvedNeedsConf.length > 0
                            ? "Confirm or skip all items in Tab 2 first"
                            : "Commit selected matched trips"
                        }
                        className="rounded-full bg-[#F36523] px-4 py-1.5 font-bold text-white shadow hover:bg-[#d95317] transition disabled:opacity-40"
                      >
                        {committing ? "Committing..." : `Commit ${selectedReadyKeys.size} Selected Trip(s)`}
                      </button>
                    )}
                  </div>
                </div>
                {preview.readyToSync.map((trip) => {
                  const isChecked = selectedReadyKeys.has(trip.tripKey);
                  return (
                    <label
                      key={trip.tripKey}
                      className={`block cursor-pointer rounded-2xl border p-4 shadow-sm space-y-2 text-xs transition ${
                        isChecked
                          ? "border-emerald-300 bg-white"
                          : "border-[#E8DFD1] bg-white/60 opacity-60"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setSelectedReadyKeys((prev) => {
                                const next = new Set(prev);
                                if (next.has(trip.tripKey)) next.delete(trip.tripKey);
                                else next.add(trip.tripKey);
                                return next;
                              });
                            }}
                          />
                          <span className="font-bold text-sm text-[#1F1A17]">{trip.travellerName}</span>
                          {trip.customerCode && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                              {trip.customerCode}
                            </span>
                          )}
                          {trip.existingDealRef && (
                            <span className="font-mono text-[11px] font-bold text-[#F36523]">
                              {trip.existingDealRef}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-[#6B5F57]">
                          QT: {trip.zohoEstimateNumber || "—"} → SO: {trip.zohoSalesOrderNumber || "—"} → INV:{" "}
                          {trip.zohoInvoiceNumber || "—"}
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-x-5 gap-y-1 pl-6 text-[#4A413B]">
                        <span><strong>Destination:</strong> {trip.destination}</span>
                        <span><strong>Dates:</strong> {trip.travelStartDate || trip.travelMonth || "TBD"}</span>
                        <span><strong>Land Journey:</strong> ₹{trip.buckets.landJourneyTotal.toLocaleString("en-IN")}</span>
                        <span><strong>Flights/Train:</strong> ₹{trip.buckets.flightsTrainTotal.toLocaleString("en-IN")}</span>
                        <span><strong>Paid:</strong> ₹{trip.amountPaid.toLocaleString("en-IN")}</span>
                        <span><strong>Balance Due:</strong> ₹{trip.balanceDue.toLocaleString("en-IN")}</span>
                      </div>
                    </label>
                  );
                })}
              </>
            )}
          </div>
        )}

        {/* Tab 2: Needs Line-Item Confirmation (Mandatory Gate) */}
        {activeTab === "needs_confirmation" && (
          <div className="space-y-3">
            {(preview?.needsConfirmation || []).length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
                <span>
                  <strong>{mappedNeedsConfCount}</strong> mapped • <strong>{unresolvedNeedsConf.length}</strong>{" "}
                  item(s) pending confirmation or skip before commit.
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {mappedNeedsConfCount > 0 && (
                    <button
                      type="button"
                      disabled={committing}
                      onClick={() => handleCommit(true)}
                      className="rounded-full bg-[#F36523] px-4 py-1.5 font-bold text-white shadow hover:bg-[#d95317] transition disabled:opacity-50"
                    >
                      {committing
                        ? "Saving..."
                        : unresolvedNeedsConf.length > 0
                          ? `Save ${mappedNeedsConfCount} Mapped (Skip ${unresolvedNeedsConf.length} Unmapped)`
                          : `Save & Commit ${mappedNeedsConfCount} Mapped`}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSkippedUids((prev) => {
                        const next = new Set(prev);
                        for (const item of preview!.needsConfirmation) {
                          if (!confirmedMappings[item.uid]?.targetTripKey) {
                            next.add(item.uid);
                          }
                        }
                        return next;
                      });
                    }}
                    className="rounded-full border border-amber-400 bg-white px-3.5 py-1.5 font-bold text-[#1F1A17] hover:border-[#F36523]"
                  >
                    Skip All Unmapped
                  </button>
                </div>
              </div>
            )}
            {(preview?.needsConfirmation || []).length === 0 ? (
              <div className="rounded-2xl border border-[#E8DFD1] bg-white p-8 text-center text-sm text-[#6B5F57]">
                Zero items require manual confirmation.
              </div>
            ) : (
              preview!.needsConfirmation.map((item: ConfirmationGateItem) => {
                const isSkipped = skippedUids.has(item.uid);
                const mappedKey = confirmedMappings[item.uid]?.targetTripKey || "";
                return (
                  <div
                    key={item.uid}
                    className={`rounded-2xl border p-4 shadow-sm space-y-3 text-xs ${
                      isSkipped
                        ? "border-[#E8DFD1] bg-white/60 opacity-60"
                        : mappedKey
                          ? "border-emerald-300 bg-emerald-50/40"
                          : "border-amber-300 bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full bg-[#F5951C]/20 px-2.5 py-0.5 text-[10px] font-bold text-[#B45309]">
                          {item.sourceDocType}: {item.sourceDocNumber}
                        </span>
                        <span className="font-bold text-[#1F1A17]">{item.vendorOrContactName}</span>
                        <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-[10px] font-bold text-red-800">
                          {item.conflictReason}
                        </span>
                      </div>
                      <span className="font-bold text-[#1F1A17]">
                        ₹{item.taxInclusiveAmount.toLocaleString("en-IN")} (Qty {item.quantity})
                      </span>
                    </div>

                    <p className="text-[#4A413B]">{item.lineDescription}</p>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <select
                        disabled={isSkipped}
                        value={mappedKey}
                        onChange={(e) => {
                          const val = e.target.value;
                          setConfirmedMappings((prev) => ({
                            ...prev,
                            [item.uid]: { targetTripKey: val },
                          }));
                        }}
                        className="flex-1 min-w-[240px] rounded-xl border border-[#D8CEBE] bg-white px-3 py-1.5 text-xs text-[#1F1A17] disabled:opacity-50"
                      >
                        <option value="">Select Target Booking (DDSMV-YY-XXX)...</option>
                        {(preview?.availableTargetDeals || []).map((t) => (
                          <option key={t.key} value={t.key}>
                            {t.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          setSkippedUids((prev) => {
                            const next = new Set(prev);
                            if (next.has(item.uid)) next.delete(item.uid);
                            else next.add(item.uid);
                            return next;
                          });
                        }}
                        className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                          isSkipped
                            ? "border-[#F36523] bg-[#F36523] text-white"
                            : "border-[#D8CEBE] bg-white text-[#6B5F57] hover:border-[#F5951C]"
                        }`}
                      >
                        {isSkipped ? "Skipped (Click to Undo)" : "Skip / Leave Unlinked"}
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Tab 3: Site Trips Without Zoho Docs */}
        {activeTab === "site_only" && (
          <div className="space-y-3">
            {(preview?.siteTripsWithoutZoho || []).length === 0 ? (
              <div className="rounded-2xl border border-[#E8DFD1] bg-white p-8 text-center text-sm text-[#6B5F57]">
                No confirmed site trips without Zoho records.
              </div>
            ) : (
              preview!.siteTripsWithoutZoho.map((trip) => {
                const checked = includedSiteOnly.has(trip.tripKey);
                return (
                  <label
                    key={trip.tripKey}
                    className="flex items-center justify-between gap-4 rounded-2xl border border-[#E8DFD1] bg-white p-4 text-xs cursor-pointer"
                  >
                    <div>
                      <p className="font-bold text-sm text-[#1F1A17]">{trip.travellerName}</p>
                      <p className="text-[#6B5F57]">
                        {trip.destination} • {trip.travelStartDate || trip.travelMonth || "TBD"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 font-bold text-[#F36523]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          setIncludedSiteOnly((prev) => {
                            const next = new Set(prev);
                            if (next.has(trip.tripKey)) next.delete(trip.tripKey);
                            else next.add(trip.tripKey);
                            return next;
                          });
                        }}
                      />
                      <span>Import as Booked/Won</span>
                    </div>
                  </label>
                );
              })
            )}
          </div>
        )}

        {/* Tab 4: Unpaired Zoho Docs & Live Unlinked Webhooks */}
        {activeTab === "unpaired_zoho" && (
          <div className="space-y-3">
            {(preview?.unpairedZohoDocs || []).length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E8DFD1] bg-white px-4 py-2.5 text-xs text-[#4A413B]">
                <span>
                  Link unpaired Zoho invoices/orders to an active booking, create a new CRM deal, or skip.{" "}
                  <strong>{tab4ActionCount}</strong> selected for save.
                </span>
                {tab4ActionCount > 0 && (
                  <button
                    type="button"
                    disabled={committing}
                    onClick={() => handleCommit(true)}
                    className="rounded-full bg-[#F36523] px-4 py-1.5 font-bold text-white shadow hover:bg-[#d95317] transition disabled:opacity-50"
                  >
                    {committing
                      ? "Saving..."
                      : unresolvedNeedsConf.length > 0
                        ? `Save ${tab4ActionCount} Tab 4 Action(s) (Skip Pending Tab 2)`
                        : `Save ${tab4ActionCount} Tab 4 Action(s)`}
                  </button>
                )}
              </div>
            )}

            {(preview?.unpairedZohoDocs || []).map((doc) => {
              const isSkipped = skippedUids.has(doc.uid);
              const mappedKey = confirmedMappings[doc.uid]?.targetTripKey || "";
              const willCreateDeal = createDealsForUnpaired.has(doc.uid);
              return (
                <div
                  key={doc.uid}
                  className={`rounded-2xl border p-4 text-xs space-y-3 ${
                    isSkipped
                      ? "border-[#E8DFD1] bg-white/60 opacity-60"
                      : mappedKey || willCreateDeal
                        ? "border-emerald-300 bg-emerald-50/40"
                        : "border-[#E8DFD1] bg-white"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#1F1A17]">
                        {doc.sourceDocType}: {doc.sourceDocNumber} — {doc.vendorOrContactName}
                      </span>
                      <p className="text-[#6B5F57] mt-0.5">{doc.conflictReason}</p>
                    </div>
                    <span className="font-bold text-[#1F1A17]">
                      ₹{doc.taxInclusiveAmount.toLocaleString("en-IN")}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <select
                      disabled={isSkipped || willCreateDeal}
                      value={mappedKey}
                      onChange={(e) => {
                        const val = e.target.value;
                        setConfirmedMappings((prev) => ({
                          ...prev,
                          [doc.uid]: { targetTripKey: val },
                        }));
                      }}
                      className="flex-1 min-w-[240px] rounded-xl border border-[#D8CEBE] bg-white px-3 py-1.5 text-xs text-[#1F1A17] disabled:opacity-50"
                    >
                      <option value="">Link to Active Booking (DDSMV-YY-XXX)...</option>
                      {(preview?.availableTargetDeals || []).map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      disabled={isSkipped || Boolean(mappedKey)}
                      onClick={() => {
                        setCreateDealsForUnpaired((prev) => {
                          const next = new Set(prev);
                          if (next.has(doc.uid)) next.delete(doc.uid);
                          else next.add(doc.uid);
                          return next;
                        });
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition disabled:opacity-40 ${
                        willCreateDeal
                          ? "border-emerald-600 bg-emerald-600 text-white"
                          : "border-[#F5951C] bg-white text-[#B45309] hover:bg-[#F5951C]/10"
                      }`}
                    >
                      {willCreateDeal ? "✓ New CRM Deal Queued" : "+ Create New CRM Deal"}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSkippedUids((prev) => {
                          const next = new Set(prev);
                          if (next.has(doc.uid)) next.delete(doc.uid);
                          else next.add(doc.uid);
                          return next;
                        });
                      }}
                      className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition ${
                        isSkipped
                          ? "border-[#F36523] bg-[#F36523] text-white"
                          : "border-[#D8CEBE] bg-white text-[#6B5F57] hover:border-[#F5951C]"
                      }`}
                    >
                      {isSkipped ? "Skipped (Click to Undo)" : "Skip / Ignore"}
                    </button>
                  </div>
                </div>
              );
            })}

            {unlinkedWebhooks.map((wh) => {
              const whId = String(wh.id);
              const selectedTarget = webhookTargets[whId] || "";
              const targetTripId = selectedTarget.startsWith("trip:") ? selectedTarget.slice(5) : "";
              return (
                <div key={whId} className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs space-y-2">
                  <div>
                    <p className="font-bold text-[#1F1A17]">
                      Webhook: {String(wh.event_type)} ({String(wh.zoho_entity_number || wh.zoho_entity_id || "—")})
                    </p>
                    <p className="text-[#6B5F57]">{String(wh.conflict_reason)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={selectedTarget}
                      onChange={(e) => setWebhookTargets((prev) => ({ ...prev, [whId]: e.target.value }))}
                      className="flex-1 min-w-[220px] rounded-xl border border-[#D8CEBE] bg-white px-3 py-1.5 text-xs text-[#1F1A17]"
                    >
                      <option value="">Link webhook to Active Booking...</option>
                      {(preview?.availableTargetDeals || []).map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    {targetTripId && (
                      <button
                        type="button"
                        onClick={async () => {
                          await fetch("/api/portal/reconciliation/unlinked", {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json",},
                            body: JSON.stringify({ id: wh.id, action: "link", linkedTripId: targetTripId }),
                          });
                          loadUnlinkedWebhooks(session.email);
                        }}
                        className="rounded-full bg-[#F36523] px-3.5 py-1.5 font-bold text-white"
                      >
                        Link Webhook
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch("/api/portal/reconciliation/unlinked", {
                          method: "PATCH",
                          headers: { "Content-Type": "application/json",},
                          body: JSON.stringify({ id: wh.id, action: "ignore" }),
                        });
                        loadUnlinkedWebhooks(session.email);
                      }}
                      className="rounded-full border border-[#D8CEBE] bg-white px-3.5 py-1.5 font-bold text-[#6B5F57]"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              );
            })}

            {(preview?.unpairedZohoDocs || []).length === 0 && unlinkedWebhooks.length === 0 && (
              <div className="rounded-2xl border border-[#E8DFD1] bg-white p-8 text-center text-sm text-[#6B5F57]">
                No unpaired Zoho documents or pending unlinked webhooks.
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
