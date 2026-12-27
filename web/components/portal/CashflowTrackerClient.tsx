"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import SiteBrand from "@/components/brand/SiteBrand";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

interface PortalSession {
  fullName: string;
  email: string;
  role: string;
}

interface CommentRow {
  id: string;
  entity_type: "expense" | "reserve" | "trip";
  entity_id: string;
  parent_comment_id: string | null;
  author_email: string;
  author_role: string;
  body: string;
  is_resolved: boolean;
  resolved_by: string | null;
  created_at: string;
}

interface CashflowPayload {
  ok: boolean;
  callerRole: string;
  fy: { fyCode: string; label: string; startIso: string; endIso: string; nextFyCode: string };
  availableFys: Array<{ fyCode: string; label: string }>;
  zohoBank: {
    ok: boolean;
    accountName?: string;
    bankBalanceInr: number;
    zohoBooksBalanceInr: number;
    uncategorizedTransactions: number;
    feedsLastRefreshDate: string | null;
    syncedAtIso: string;
    effectiveBankBalanceInr: number;
    hasOverride: boolean;
    warning?: string;
  };
  kpis: {
    effectiveBankBalanceInr: number;
    netVendorDueInr?: number;
    committedCashInr: number;
    netAfterExpensesInr: number;
    projectedFyEndNetInr: number;
    confirmedClientDueInr: number;
    confirmedVendorDueInr: number;
    confirmedVendorForexCoveredInr?: number;
    pendingOutputGstInr: number;
    totalForeseenExpensesInr: number;
    pipelineEstimatedNetInr: number;
  };
  tripsWarning?: string | null;
  expenses: Array<{
    id: string;
    item_name: string;
    entry_mode: "recurring" | "flat";
    monthly_rate: number | null;
    months_remaining: number | null;
    amount_inr: number;
    actual_paid_inr: number;
    notes: string | null;
  }>;
  reserves: Array<{
    id: string;
    entry_type: "fd" | "partner_advance" | "forex_card";
    partner_name: string | null;
    amount_inr: number;
    notes: string | null;
  }>;
  committedTrips: Array<{
    id: string;
    dealReferenceId: string;
    customerName: string;
    destination: string;
    startDate: string | null;
    displayStage: string;
    isUnsynced: boolean;
    zohoInvoiceNumber: string | null;
    quotePriceInr?: number;
    amountReceivedInr?: number;
    syncedClientDueInr: number;
    clientDueInr: number;
    hasClientOverride: boolean;
    syncedVendorDueInr: number;
    vendorDueInr: number;
    forexCoveredInr?: number;
    netVendorDueInr?: number;
    hasVendorOverride: boolean;
    syncedOutputGstInr: number;
    outputGstDueInr: number;
    hasGstOverride: boolean;
    isGstRemitted: boolean;
    bookingProbability?: number;
    estimatedNetInr: number;
    projectedNetInr?: number;
    categories: Array<{ category: string; vendorName: string; balancePayableInr: number }>;
  }>;
  pipelineTrips: Array<{
    id: string;
    dealReferenceId: string;
    customerName: string;
    destination: string;
    startDate: string | null;
    bookingProbability?: number;
    estimatedNetInr: number;
    projectedNetInr?: number;
  }>;
  comments: CommentRow[];
  snapshots: Array<{ id: string; label: string; created_by: string; created_at: string }>;
}

const PARTNERS = ["Vivek", "Anand", "Dinesh", "Sathya"] as const;

function inr(n: number): string {
  return `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export default function CashflowTrackerClient() {
  const router = useRouter();
  const [session, setSession] = useState<PortalSession | null>(null);
  const [fyCode, setFyCode] = useState<string>("");
  const [data, setData] = useState<CashflowPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Forms
  const [expName, setExpName] = useState("");
  const [expMode, setExpMode] = useState<"recurring" | "flat">("recurring");
  const [expRate, setExpRate] = useState("");
  const [expMonths, setExpMonths] = useState("");
  const [expFlat, setExpFlat] = useState("");
  const [expPaid, setExpPaid] = useState("");
  const [expNotes, setExpNotes] = useState("");

  const [resType, setResType] = useState<"fd" | "partner_advance" | "forex_card">("fd");
  const [resPartner, setResPartner] = useState<string>(PARTNERS[0]);
  const [resAmount, setResAmount] = useState("");
  const [resNotes, setResNotes] = useState("");

  const [expandedTrips, setExpandedTrips] = useState<Set<string>>(new Set());
  const [showPipeline, setShowPipeline] = useState(false);
  const [activeCommentTarget, setActiveCommentTarget] = useState<{
    entityType: "expense" | "reserve" | "trip";
    entityId: string;
    title: string;
  } | null>(null);
  const [commentText, setCommentText] = useState("");
  const [replyToId, setReplyToId] = useState<string | null>(null);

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

  const loadCashflow = useCallback(
    async (targetFy?: string) => {
      if (!session?.email) return;
      setLoading(true);
      try {
        const qs = targetFy ? `?fy=${encodeURIComponent(targetFy)}` : "";
        const res = await fetch(`/api/portal/cashflow${qs}`, {
          headers: {},
          cache: "no-store",
        });
        const json = (await res.json()) as CashflowPayload & { message?: string };
        if (!res.ok || !json.ok) {
          setNotice({ type: "err", text: json.message || "Unable to load cashflow." });
          return;
        }
        setData(json);
        if (!fyCode) setFyCode(json.fy.fyCode);
      } catch {
        setNotice({ type: "err", text: "Network error loading cashflow." });
      } finally {
        setLoading(false);
      }
    },
    [session, fyCode]
  );

  useEffect(() => {
    if (session?.email && (session.role === "super_admin" || session.role === "administrator")) {
      void loadCashflow(fyCode || undefined);
    } else if (session) {
      setLoading(false);
    }
  }, [session, fyCode, loadCashflow]);

  const isSuperAdmin = session?.role === "super_admin";
  const isAllowed = session?.role === "super_admin" || session?.role === "administrator";

  const commentsByEntity = useMemo(() => {
    const map = new Map<string, CommentRow[]>();
    for (const c of data?.comments || []) {
      const key = `${c.entity_type}:${c.entity_id}`;
      const list = map.get(key) || [];
      list.push(c);
      map.set(key, list);
    }
    return map;
  }, [data?.comments]);

  async function postAction(payload: Record<string, unknown>, successMsg?: string) {
    if (!session?.email) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/portal/cashflow", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ fyCode: data?.fy.fyCode || fyCode, ...payload }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!res.ok || !json.ok) {
        setNotice({ type: "err", text: json.message || "Action failed." });
        return;
      }
      if (successMsg) setNotice({ type: "ok", text: successMsg });
      await loadCashflow(data?.fy.fyCode || fyCode);
    } finally {
      setBusy(false);
    }
  }

  async function handleExportExcel() {
    if (!session?.email) return;
    const fy = data?.fy.fyCode || fyCode;
    const res = await fetch(`/api/portal/cashflow/export?fy=${encodeURIComponent(fy)}`, {
      headers: {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `smv-cashflow-${fy}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!session) return null;

  if (!isAllowed) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#FAF7F1] px-4 text-[#231F1D] dark:bg-[#0E0D0C] dark:text-white">
        <div className="max-w-md rounded-2xl border border-[#e4d2b5] bg-white p-8 text-center shadow-lg dark:border-white/10 dark:bg-[#161412]">
          <h1 className="font-serif text-2xl font-bold">Access Restricted</h1>
          <p className="mt-2 text-xs text-[#2A211C]/75 dark:text-white/70">
            Cashflow &amp; Foreseen Expenses is restricted to Super Admin and Administrator roles only.
          </p>
          <Link
            href="/portal/dashboard"
            className="mt-5 inline-block rounded-full bg-[#F36523] px-5 py-2 text-xs font-bold text-white"
          >
            Return to Operations
          </Link>
        </div>
      </main>
    );
  }

  const computedRecurring =
    expMode === "recurring"
      ? (Number(expRate) || 0) * (Number(expMonths) || 0)
      : Number(expFlat) || 0;

  return (
    <div className="min-h-screen bg-[#FAF7F1] text-[#231F1D] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
      {/* Header */}
      <header className="border-b border-white/10 bg-[#1E1A17] text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <SiteBrand variant="header" surface="dark" />
            <div className="hidden sm:block border-l border-white/15 pl-4">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#F5951C]">
                Treasury &amp; Planning
              </p>
              <h1 className="text-sm font-bold">Cashflow &amp; Foreseen Expenses</h1>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.availableFys && (
              <select
                value={data.fy.fyCode}
                onChange={(e) => setFyCode(e.target.value)}
                aria-label="Select Financial Year"
                className="rounded-lg border border-white/20 bg-[#2A211C] px-2.5 py-1.5 text-xs font-semibold text-white"
              >
                {data.availableFys.map((f) => (
                  <option key={f.fyCode} value={f.fyCode}>
                    {f.label}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => void loadCashflow(data?.fy.fyCode || fyCode)}
              disabled={loading || busy}
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold hover:border-[#F5951C]"
            >
              Refresh Zoho
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                onClick={() => {
                  const label = window.prompt("Snapshot label:", `Month-End ${new Date().toISOString().slice(0, 10)}`);
                  if (label && data) {
                    void postAction({ action: "save_snapshot", label, payload: data.kpis }, "Snapshot saved.");
                  }
                }}
                disabled={busy || !data}
                className="rounded-lg bg-[#F5951C] px-3 py-1.5 text-xs font-bold text-[#231F1D] hover:bg-[#e08515]"
              >
                Save Snapshot
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExportExcel()}
              disabled={!data}
              className="rounded-lg bg-[#F36523] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#d95418]"
            >
              Export Excel
            </button>
            <Link
              href="/portal/dashboard"
              className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold hover:bg-white/10"
            >
              ← Operations
            </Link>
            <ThemeToggle variant="compact" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {!isSuperAdmin && (
          <div className="rounded-xl border border-[#F5951C]/40 bg-[#F5951C]/10 px-4 py-2.5 text-xs font-medium text-[#5B3712] dark:text-[#F5951C]">
            View-Only Mode ({session.role}): You can review all live figures and post, reply to, resolve, or reopen line-item comments. Only Super Admin can edit financial values.
          </div>
        )}

        {notice && (
          <div
            className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
              notice.type === "ok"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
            }`}
          >
            {notice.text}
          </div>
        )}

        {data?.zohoBank.warning && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300">
            Zoho Sync Notice: {data.zohoBank.warning}
          </div>
        )}

        {/* Top 4 KPI Cards */}
        {data && (
          <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#e4d2b5] bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#161412]">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#F36523]">
                  Bank Balance (Zoho)
                </p>
                {data.zohoBank.hasOverride && (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                    Override Active
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-2xl font-bold">{inr(data.kpis.effectiveBankBalanceInr)}</p>
              <p className="mt-1 text-[11px] text-[#2A211C]/70 dark:text-white/65">
                Zoho Books: {inr(data.zohoBank.zohoBooksBalanceInr)} • {data.zohoBank.uncategorizedTransactions} uncategorized
                {data.zohoBank.feedsLastRefreshDate ? ` • Feed ${data.zohoBank.feedsLastRefreshDate}` : ""}
              </p>
              {isSuperAdmin && (
                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const val = window.prompt("Manual Bank Balance override (INR):", String(data.kpis.effectiveBankBalanceInr));
                      if (val !== null && !Number.isNaN(Number(val))) {
                        void postAction({
                          action: "set_override",
                          scope: "bank_balance",
                          targetKey: "primary",
                          syncedValueInr: data.zohoBank.bankBalanceInr,
                          overrideValueInr: Number(val),
                        });
                      }
                    }}
                    className="text-[11px] font-bold text-[#F36523] hover:underline"
                  >
                    Override
                  </button>
                  {data.zohoBank.hasOverride && (
                    <button
                      type="button"
                      onClick={() =>
                        void postAction({
                          action: "reset_override",
                          scope: "bank_balance",
                          targetKey: "primary",
                        })
                      }
                      className="text-[11px] font-semibold text-[#5B3712] hover:underline dark:text-white/70"
                    >
                      Reset to Synced ({inr(data.zohoBank.bankBalanceInr)})
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#e4d2b5] bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#161412]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#F5951C]">
                Committed Cash
              </p>
              <p className="mt-1.5 text-2xl font-bold">{inr(data.kpis.committedCashInr)}</p>
              <p className="mt-1 text-[11px] text-[#2A211C]/70 dark:text-white/65">
                +{inr(data.kpis.confirmedClientDueInr)} Client −{" "}
                {inr(data.kpis.netVendorDueInr ?? data.kpis.confirmedVendorDueInr)} Vendor
                {(data.kpis.confirmedVendorForexCoveredInr ?? 0) > 0
                  ? ` (${inr(data.kpis.confirmedVendorForexCoveredInr ?? 0)} via Forex Card)`
                  : ""}{" "}
                − {inr(data.kpis.pendingOutputGstInr)} GST
              </p>
            </div>

            <div className="rounded-2xl border border-[#e4d2b5] bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#161412]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#F36523]">
                Net After Expenses
              </p>
              <p className="mt-1.5 text-2xl font-bold">{inr(data.kpis.netAfterExpensesInr)}</p>
              <p className="mt-1 text-[11px] text-[#2A211C]/70 dark:text-white/65">
                Total Foreseen Expenses: {inr(data.kpis.totalForeseenExpensesInr)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#e4d2b5] bg-white p-4 shadow-sm dark:border-white/10 dark:bg-[#161412]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Projected FY-End Net
              </p>
              <p className="mt-1.5 text-2xl font-bold">{inr(data.kpis.projectedFyEndNetInr)}</p>
              <p className="mt-1 text-[11px] text-[#2A211C]/70 dark:text-white/65">
                Includes Pipeline Est.: +{inr(data.kpis.pipelineEstimatedNetInr)}
              </p>
            </div>
          </section>
        )}

        {/* Foreseen Expenses + Reserves Memo */}
        {data && (
          <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
            {/* Foreseen Expenses */}
            <section className="rounded-2xl border border-[#e4d2b5] bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#161412]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-serif text-xl font-bold">
                    Foreseen Expenses ({data.fy.label})
                  </h2>
                  <p className="text-xs text-[#2A211C]/70 dark:text-white/65">
                    Every entered expense counts toward Total Exp ({inr(data.kpis.totalForeseenExpensesInr)}).
                  </p>
                </div>
                {isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      void postAction(
                        { action: "copy_recurring_to_next_fy" },
                        `Copied recurring expenses to ${data.fy.nextFyCode}.`
                      )
                    }
                    className="rounded-lg border border-[#F5951C] px-3 py-1 text-xs font-bold text-[#231F1D] hover:bg-[#F5951C]/15 dark:text-[#F5951C]"
                  >
                    Copy Recurring → {data.fy.nextFyCode}
                  </button>
                )}
              </div>

              {isSuperAdmin && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!expName.trim()) return;
                    void postAction(
                      {
                        action: "upsert_expense",
                        itemName: expName,
                        entryMode: expMode,
                        monthlyRate: expMode === "recurring" ? Number(expRate) : null,
                        monthsRemaining: expMode === "recurring" ? Number(expMonths) : null,
                        amountInr: computedRecurring,
                        actualPaidInr: Number(expPaid || 0),
                        notes: expNotes,
                      },
                      "Expense saved."
                    );
                    setExpName("");
                    setExpRate("");
                    setExpMonths("");
                    setExpFlat("");
                    setExpPaid("");
                    setExpNotes("");
                  }}
                  className="mt-4 grid gap-2 rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-3 text-xs dark:border-white/10 dark:bg-[#0E0D0C] sm:grid-cols-6"
                >
                  <input
                    required
                    placeholder="Item (e.g. Rent, Payout)"
                    value={expName}
                    onChange={(e) => setExpName(e.target.value)}
                    className="rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 sm:col-span-2 dark:border-white/15 dark:bg-[#161412]"
                  />
                  <select
                    value={expMode}
                    onChange={(e) => setExpMode(e.target.value === "flat" ? "flat" : "recurring")}
                    className="rounded-lg border border-[#2A211C]/20 bg-white px-2 py-1.5 dark:border-white/15 dark:bg-[#161412]"
                  >
                    <option value="recurring">Monthly × Mos</option>
                    <option value="flat">Flat Amount</option>
                  </select>
                  {expMode === "recurring" ? (
                    <>
                      <input
                        type="number"
                        step="0.01"
                        placeholder="Rate/mo"
                        value={expRate}
                        onChange={(e) => setExpRate(e.target.value)}
                        className="rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161412]"
                      />
                      <input
                        type="number"
                        placeholder="Months"
                        value={expMonths}
                        onChange={(e) => setExpMonths(e.target.value)}
                        className="rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161412]"
                      />
                    </>
                  ) : (
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Amount (INR)"
                      value={expFlat}
                      onChange={(e) => setExpFlat(e.target.value)}
                      className="rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 sm:col-span-2 dark:border-white/15 dark:bg-[#161412]"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-lg bg-[#F36523] px-3 py-1.5 font-bold text-white hover:bg-[#d95418]"
                  >
                    + Add ({inr(computedRecurring)})
                  </button>
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Actual Paid (opt)"
                    value={expPaid}
                    onChange={(e) => setExpPaid(e.target.value)}
                    className="rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 sm:col-span-2 dark:border-white/15 dark:bg-[#161412]"
                  />
                  <input
                    placeholder="Notes (optional)"
                    value={expNotes}
                    onChange={(e) => setExpNotes(e.target.value)}
                    className="rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 sm:col-span-4 dark:border-white/15 dark:bg-[#161412]"
                  />
                </form>
              )}

              <div className="mt-4 overflow-x-auto">
                {data.expenses.length === 0 ? (
                  <p className="py-6 text-center text-xs text-[#2A211C]/60 dark:text-white/60">
                    No foreseen expenses entered yet for {data.fy.label}.
                  </p>
                ) : (
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#e4d2b5] text-[11px] uppercase text-[#5B3712] dark:border-white/10 dark:text-white/60">
                      <tr>
                        <th className="py-2 pr-3">Item</th>
                        <th className="py-2 pr-3">Basis</th>
                        <th className="py-2 pr-3 text-right">Approx Cost</th>
                        <th className="py-2 pr-3 text-right">Actual Paid</th>
                        <th className="py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e4d2b5]/50 dark:divide-white/10">
                      {data.expenses.map((exp) => {
                        const rowComments = commentsByEntity.get(`expense:${exp.id}`) || [];
                        const openCount = rowComments.filter((c) => !c.is_resolved).length;
                        return (
                          <tr key={exp.id}>
                            <td className="py-2 pr-3 font-semibold">
                              {exp.item_name}
                              {exp.notes && (
                                <p className="text-[10px] font-normal text-[#2A211C]/65 dark:text-white/60">
                                  {exp.notes}
                                </p>
                              )}
                            </td>
                            <td className="py-2 pr-3 text-[#2A211C]/75 dark:text-white/75">
                              {exp.entry_mode === "recurring"
                                ? `${inr(exp.monthly_rate || 0)} × ${exp.months_remaining || 0}m`
                                : "Flat"}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono font-semibold">
                              {inr(exp.amount_inr)}
                            </td>
                            <td className="py-2 pr-3 text-right font-mono">
                              {inr(exp.actual_paid_inr)}
                            </td>
                            <td className="py-2 text-right space-x-2">
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveCommentTarget({
                                    entityType: "expense",
                                    entityId: exp.id,
                                    title: exp.item_name,
                                  })
                                }
                                className="rounded border border-[#e4d2b5] px-2 py-0.5 text-[11px] font-semibold hover:border-[#F36523] dark:border-white/15"
                              >
                                💬 {rowComments.length}
                                {openCount > 0 ? ` (${openCount} open)` : ""}
                              </button>
                              {isSuperAdmin && (
                                <button
                                  type="button"
                                  onClick={() => void postAction({ action: "delete_expense", id: exp.id }, "Expense deleted.")}
                                  className="text-[11px] font-semibold text-rose-600 hover:underline"
                                >
                                  Remove
                                </button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </section>

            {/* Reserves & Partner Advances (Memo) */}
            <section className="rounded-2xl border border-[#e4d2b5] bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#161412]">
              <h2 className="font-serif text-xl font-bold">
                Reserves &amp; Partner Advances (Memo)
              </h2>
              <p className="mt-1 text-xs text-[#2A211C]/70 dark:text-white/65">
                Tracked separately outside Company Fund &amp; Total Exp.
              </p>

              {isSuperAdmin && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!resAmount) return;
                    void postAction(
                      {
                        action: "upsert_reserve",
                        entryType: resType,
                        partnerName: resType === "partner_advance" ? resPartner : null,
                        amountInr: Number(resAmount),
                        notes: resNotes,
                      },
                      "Memo entry saved."
                    );
                    setResAmount("");
                    setResNotes("");
                  }}
                  className="mt-4 space-y-2 rounded-xl border border-[#e4d2b5] bg-[#FAF7F1] p-3 text-xs dark:border-white/10 dark:bg-[#0E0D0C]"
                >
                  <div className="flex gap-2">
                    <select
                      value={resType}
                      onChange={(e) => {
                        const v = e.target.value;
                        setResType(v === "partner_advance" ? "partner_advance" : v === "forex_card" ? "forex_card" : "fd");
                      }}
                      className="flex-1 rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161412]"
                    >
                      <option value="fd">Fixed Deposit (FD)</option>
                      <option value="partner_advance">Partner Advance</option>
                      <option value="forex_card">Forex Card (Pre-Loaded)</option>
                    </select>
                    {resType === "partner_advance" && (
                      <select
                        value={resPartner}
                        onChange={(e) => setResPartner(e.target.value)}
                        className="rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161412]"
                      >
                        {PARTNERS.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.01"
                      required
                      placeholder="Amount (INR)"
                      value={resAmount}
                      onChange={(e) => setResAmount(e.target.value)}
                      className="w-36 rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161412]"
                    />
                    <input
                      placeholder="Notes"
                      value={resNotes}
                      onChange={(e) => setResNotes(e.target.value)}
                      className="flex-1 rounded-lg border border-[#2A211C]/20 bg-white px-2.5 py-1.5 dark:border-white/15 dark:bg-[#161412]"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-lg bg-[#F5951C] px-3 py-1.5 font-bold text-[#231F1D]"
                    >
                      + Add
                    </button>
                  </div>
                </form>
              )}

              <div className="mt-4 space-y-2">
                {data.reserves.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[#2A211C]/60 dark:text-white/60">
                    No reserves or partner advances recorded.
                  </p>
                ) : (
                  data.reserves.map((r) => {
                    const rowComments = commentsByEntity.get(`reserve:${r.id}`) || [];
                    return (
                      <div
                        key={r.id}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[#e4d2b5] p-3 text-xs dark:border-white/10"
                      >
                        <div>
                          <p className="font-bold">
                            {r.entry_type === "fd"
                              ? "Fixed Deposit (FD)"
                              : r.entry_type === "forex_card"
                                ? "Forex Card (Pre-Loaded)"
                                : `Partner Advance · ${r.partner_name || "Partner"}`}
                          </p>
                          {r.notes && <p className="text-[11px] text-[#2A211C]/65 dark:text-white/60">{r.notes}</p>}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold">{inr(r.amount_inr)}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setActiveCommentTarget({
                                entityType: "reserve",
                                entityId: r.id,
                                title:
                                  r.entry_type === "fd"
                                    ? "Fixed Deposit"
                                    : r.entry_type === "forex_card"
                                      ? "Forex Card (Pre-Loaded)"
                                      : `Partner Advance (${r.partner_name})`,
                              })
                            }
                            className="rounded border border-[#e4d2b5] px-1.5 py-0.5 text-[10px] dark:border-white/15"
                          >
                            💬 {rowComments.length}
                          </button>
                          {isSuperAdmin && (
                            <button
                              type="button"
                              onClick={() => void postAction({ action: "delete_reserve", id: r.id })}
                              className="text-[11px] text-rose-600 hover:underline"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </section>
          </div>
        )}

        {/* Trips Cashflow (Committed) */}
        {data && (
          <section className="rounded-2xl border border-[#e4d2b5] bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#161412]">
            {data.tripsWarning && (
              <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                ⚠️ {data.tripsWarning}
              </div>
            )}
            <h2 className="font-serif text-xl font-bold">
              Trips Cashflow — Committed ({data.committedTrips.length})
            </h2>
            <p className="text-xs text-[#2A211C]/70 dark:text-white/65">
              Assigned to {data.fy.label} by Travel Start Date. Output GST pulls strictly from Zoho Books PAID invoices.
            </p>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#e4d2b5] text-[11px] uppercase text-[#5B3712] dark:border-white/10 dark:text-white/60">
                  <tr>
                    <th className="py-2 pr-3">Trip</th>
                    <th className="py-2 pr-3">Stage</th>
                    <th className="py-2 pr-3 text-right">Client Due</th>
                    <th className="py-2 pr-3 text-right">Vendor Due</th>
                    <th className="py-2 pr-3 text-right">Output GST Due</th>
                    <th className="py-2 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e4d2b5]/50 dark:divide-white/10">
                  {data.committedTrips.map((t) => {
                    const expanded = expandedTrips.has(t.id);
                    const rowComments = commentsByEntity.get(`trip:${t.id}`) || [];
                    const openCount = rowComments.filter((c) => !c.is_resolved).length;
                    return (
                      <>
                        <tr key={t.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-bold">
                              {t.dealReferenceId} · {t.customerName}
                            </p>
                            <p className="text-[11px] text-[#2A211C]/70 dark:text-white/65">
                              {t.destination} {t.startDate ? `• Start ${t.startDate.slice(0, 10)}` : ""}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 space-x-1">
                            <span className="rounded-full bg-[#F5951C]/20 px-2 py-0.5 text-[10px] font-bold text-[#5B3712] dark:text-[#F5951C]">
                              {t.displayStage}
                            </span>
                            {t.isUnsynced && (
                              <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                                Unsynced
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono">
                            <div>
                              {inr(t.clientDueInr)}
                              {t.hasClientOverride && <span className="ml-1 text-[10px] text-amber-600">*</span>}
                            </div>
                            {(t.quotePriceInr ?? 0) > 0 && (
                              <p className="text-[10px] text-[#2A211C]/60 dark:text-white/55">
                                Quote {inr(t.quotePriceInr ?? 0)} · Paid {inr(t.amountReceivedInr ?? 0)}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono">
                            <div>
                              {inr(t.netVendorDueInr ?? t.vendorDueInr)}
                              {t.hasVendorOverride && <span className="ml-1 text-[10px] text-amber-600">*</span>}
                            </div>
                            {(t.forexCoveredInr ?? 0) > 0 && (
                              <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                                Gross {inr(t.vendorDueInr)} · Forex {inr(t.forexCoveredInr ?? 0)}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono">
                            {t.isGstRemitted ? "Remitted" : inr(t.outputGstDueInr)}
                          </td>
                          <td className="py-2.5 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() =>
                                setActiveCommentTarget({
                                  entityType: "trip",
                                  entityId: t.id,
                                  title: `${t.dealReferenceId} (${t.customerName})`,
                                })
                              }
                              className="rounded border border-[#e4d2b5] px-2 py-0.5 text-[11px] dark:border-white/15"
                            >
                              💬 {rowComments.length}
                              {openCount > 0 ? ` (${openCount})` : ""}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedTrips((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(t.id)) next.delete(t.id);
                                  else next.add(t.id);
                                  return next;
                                })
                              }
                              className="font-bold text-[#F36523] hover:underline"
                            >
                              {expanded ? "Hide" : "Details"}
                            </button>
                          </td>
                        </tr>
                        {expanded && (
                          <tr key={`${t.id}-exp`} className="bg-[#FAF7F1] dark:bg-[#0E0D0C]">
                            <td colSpan={6} className="p-3 space-y-2">
                              <div className="flex flex-wrap gap-3 text-[11px]">
                                {t.categories.length === 0 ? (
                                  <span className="text-[#2A211C]/60 dark:text-white/60">No open vendor payables.</span>
                                ) : (
                                  t.categories.map((c, idx) => (
                                    <span key={idx} className="rounded-lg border border-[#e4d2b5] bg-white px-2.5 py-1 dark:border-white/10 dark:bg-[#161412]">
                                      {c.category} ({c.vendorName}): <strong>{inr(c.balancePayableInr)}</strong>
                                    </span>
                                  ))
                                )}
                              </div>
                              {isSuperAdmin && (
                                <div className="flex flex-wrap gap-3 pt-1 text-[11px]">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const v = window.prompt("Override Client Due (INR):", String(t.clientDueInr));
                                      if (v !== null && !Number.isNaN(Number(v))) {
                                        void postAction({
                                          action: "set_override",
                                          scope: "trip_client_due",
                                          targetKey: t.id,
                                          syncedValueInr: t.syncedClientDueInr,
                                          overrideValueInr: Number(v),
                                        });
                                      }
                                    }}
                                    className="font-bold text-[#F36523] hover:underline"
                                  >
                                    Override Client Due
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const v = window.prompt("Override Vendor Due (INR):", String(t.vendorDueInr));
                                      if (v !== null && !Number.isNaN(Number(v))) {
                                        void postAction({
                                          action: "set_override",
                                          scope: "trip_vendor_due",
                                          targetKey: t.id,
                                          syncedValueInr: t.syncedVendorDueInr,
                                          overrideValueInr: Number(v),
                                        });
                                      }
                                    }}
                                    className="font-bold text-[#F36523] hover:underline"
                                  >
                                    Override Vendor Due
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const v = window.prompt(
                                        "Amount already pre-loaded on Forex Card for this trip's vendor payables (INR):",
                                        String(t.forexCoveredInr ?? 0)
                                      );
                                      if (v !== null && !Number.isNaN(Number(v))) {
                                        const val = Math.max(0, Number(v));
                                        if (val === 0) {
                                          void postAction({
                                            action: "reset_override",
                                            scope: "trip_forex_covered",
                                            targetKey: t.id,
                                          });
                                        } else {
                                          void postAction({
                                            action: "set_override",
                                            scope: "trip_forex_covered",
                                            targetKey: t.id,
                                            syncedValueInr: t.vendorDueInr,
                                            overrideValueInr: val,
                                          });
                                        }
                                      }
                                    }}
                                    className="font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                                  >
                                    {(t.forexCoveredInr ?? 0) > 0 ? "Edit Forex Card Covered" : "Set Forex Card Covered"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void postAction({
                                        action: t.isGstRemitted ? "reset_override" : "set_override",
                                        scope: "gst_remitted",
                                        targetKey: t.id,
                                        syncedValueInr: t.syncedOutputGstInr,
                                        overrideValueInr: 0,
                                      })
                                    }
                                    className="font-bold text-emerald-700 hover:underline dark:text-emerald-400"
                                  >
                                    {t.isGstRemitted ? "Unmark GST Remitted" : "Mark GST Remitted"}
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Collapsible Pipeline Forecast */}
        {data && (
          <section className="rounded-2xl border border-[#e4d2b5] bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#161412]">
            <button
              type="button"
              onClick={() => setShowPipeline((v) => !v)}
              className="flex w-full items-center justify-between text-left"
            >
              <div>
                <h2 className="font-serif text-lg font-bold">
                  Pipeline Forecast — Inquiry &amp; Proposal ({data.pipelineTrips.length})
                </h2>
                <p className="text-xs text-[#2A211C]/70 dark:text-white/65">
                  Separate from Committed Cash ({inr(data.kpis.pipelineEstimatedNetInr)} est. net).
                </p>
              </div>
              <span className="text-xs font-bold text-[#F36523]">{showPipeline ? "Collapse ▲" : "Expand ▼"}</span>
            </button>

            {showPipeline && (
              <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {data.pipelineTrips.map((p) => {
                  const prob = p.bookingProbability ?? 0;
                  const included = prob >= 60;
                  return (
                    <div key={p.id} className="rounded-xl border border-[#e4d2b5] p-3 text-xs dark:border-white/10">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold">{p.dealReferenceId} · {p.customerName}</p>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            included
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-[#2A211C]/10 text-[#2A211C]/70 dark:bg-white/10 dark:text-white/65"
                          }`}
                        >
                          {prob}% {included ? "Included" : "Excluded (<60%)"}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#2A211C]/70 dark:text-white/65">
                        {p.destination} • Est. Profit: <strong>{inr(p.estimatedNetInr)}</strong>
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Line-Item Comment Thread Modal */}
      {activeCommentTarget && data && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#e4d2b5] bg-white shadow-2xl dark:border-white/15 dark:bg-[#161412]">
            <div className="flex items-center justify-between bg-[#1E1A17] px-5 py-3.5 text-white">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5951C]">Line-Item Comments</p>
                <h3 className="text-sm font-bold">{activeCommentTarget.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveCommentTarget(null);
                  setReplyToId(null);
                }}
                className="rounded border border-white/20 px-2.5 py-1 text-xs"
              >
                Close
              </button>
            </div>
            <div className="flex-1 space-y-2.5 overflow-y-auto p-5 text-xs">
              {(commentsByEntity.get(`${activeCommentTarget.entityType}:${activeCommentTarget.entityId}`) || []).map((c) => (
                <div
                  key={c.id}
                  className={`rounded-xl border p-3 ${
                    c.is_resolved
                      ? "border-emerald-500/30 bg-emerald-500/5 opacity-75"
                      : "border-[#e4d2b5] bg-[#FAF7F1] dark:border-white/10 dark:bg-[#0E0D0C]"
                  } ${c.parent_comment_id ? "ml-5" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">
                      {c.author_email} <span className="text-[10px] font-normal uppercase text-[#F36523]">({c.author_role})</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setReplyToId(c.id)}
                        className="text-[11px] font-semibold text-[#F36523] hover:underline"
                      >
                        Reply
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void postAction({
                            action: "toggle_resolve_comment",
                            commentId: c.id,
                            isResolved: !c.is_resolved,
                          })
                        }
                        className="rounded border border-[#e4d2b5] px-2 py-0.5 text-[10px] font-bold dark:border-white/15"
                      >
                        {c.is_resolved ? "✓ Resolved (Reopen)" : "✓ Resolve"}
                      </button>
                    </div>
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap">{c.body}</p>
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!commentText.trim()) return;
                void postAction({
                  action: "add_comment",
                  entityType: activeCommentTarget.entityType,
                  entityId: activeCommentTarget.entityId,
                  parentCommentId: replyToId,
                  body: commentText,
                });
                setCommentText("");
                setReplyToId(null);
              }}
              className="border-t border-[#e4d2b5] p-4 space-y-2 dark:border-white/10"
            >
              {replyToId && (
                <p className="text-[11px] text-[#F36523]">
                  Replying in thread{" "}
                  <button type="button" onClick={() => setReplyToId(null)} className="underline">
                    (cancel)
                  </button>
                </p>
              )}
              <div className="flex gap-2">
                <input
                  required
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Write a note or question..."
                  className="flex-1 rounded-lg border border-[#2A211C]/20 bg-white px-3 py-1.5 text-xs dark:border-white/15 dark:bg-[#0E0D0C]"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#F36523] px-4 py-1.5 text-xs font-bold text-white"
                >
                  Post
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
