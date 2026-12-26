import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { ADMIN_ONLY_ROLES, getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { fetchPaidInvoiceOutputGst, fetchPrimaryZohoBankAccount } from "@/lib/zoho/books-client";
import {
  classifyCashflowTripStage,
  computeCashflowKpis,
  computePipelineProjectedNet,
  getAvailableFyOptions,
  getDefaultFyCode,
  isTripInFy,
  parseFyWindow,
} from "@/lib/portal/cashflow-service";

export const runtime = "nodejs";

function unauthorized() {
  return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
}

function forbidden(msg = "Access restricted to Admin and Super Admin.") {
  return NextResponse.json({ ok: false, message: msg }, { status: 403 });
}

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) return unauthorized();
  if (!ADMIN_ONLY_ROLES.has(caller.role)) return forbidden();

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database configuration missing." }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const fy = parseFyWindow(searchParams.get("fy") || getDefaultFyCode());
  const headers = getAdminHeaders(config.secretKey);

  const [
    zohoBank,
    zohoPaidGst,
    tripsRes,
    paymentsRes,
    bookingsRes,
    expensesRes,
    reservesRes,
    overridesRes,
    commentsRes,
    snapshotsRes,
  ] = await Promise.all([
    fetchPrimaryZohoBankAccount(),
    fetchPaidInvoiceOutputGst(),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?select=id,deal_reference_id,destination,deal_stage,trip_status,payment_status,booking_probability,start_date,end_date,quote_price,actual_cost,balance_due,zoho_salesorder_id,zoho_invoice_id,zoho_invoice_number,created_at,workspace_customers(primary_name)&order=start_date.asc.nullslast&limit=1000`,
      { method: "GET", headers, signal: AbortSignal.timeout(7000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trip_payments?select=trip_id,amount_inr,verification_status&limit=2000`,
      { method: "GET", headers, signal: AbortSignal.timeout(7000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trip_bookings?select=id,trip_id,category,vendor_name,balance_payable_inr,payable_status&limit=2000`,
      { method: "GET", headers, signal: AbortSignal.timeout(7000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/cashflow_expenses?fy_code=eq.${encodeURIComponent(fy.fyCode)}&order=updated_at.asc`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/cashflow_reserves?fy_code=eq.${encodeURIComponent(fy.fyCode)}&order=updated_at.asc`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/cashflow_overrides?fy_code=eq.${encodeURIComponent(fy.fyCode)}`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/cashflow_comments?fy_code=eq.${encodeURIComponent(fy.fyCode)}&order=created_at.asc`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/cashflow_snapshots?fy_code=eq.${encodeURIComponent(fy.fyCode)}&order=created_at.desc&limit=20`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
  ]);

  const tripsWarning = !tripsRes.ok ? `Trips query failed (HTTP ${tripsRes.status})` : null;
  const trips = tripsRes.ok ? ((await tripsRes.json()) as Array<Record<string, unknown>>) : [];
  const payments = paymentsRes.ok ? ((await paymentsRes.json()) as Array<Record<string, unknown>>) : [];
  const bookings = bookingsRes.ok ? ((await bookingsRes.json()) as Array<Record<string, unknown>>) : [];
  const expenses = expensesRes.ok ? ((await expensesRes.json()) as Array<Record<string, unknown>>) : [];
  const reserves = reservesRes.ok ? ((await reservesRes.json()) as Array<Record<string, unknown>>) : [];
  const overrides = overridesRes.ok ? ((await overridesRes.json()) as Array<Record<string, unknown>>) : [];
  const comments = commentsRes.ok ? ((await commentsRes.json()) as Array<Record<string, unknown>>) : [];
  const snapshots = snapshotsRes.ok ? ((await snapshotsRes.json()) as Array<Record<string, unknown>>) : [];

  const overrideMap = new Map<string, Record<string, unknown>>();
  for (const ov of overrides) {
    if (ov.is_active) {
      overrideMap.set(`${String(ov.scope)}:${String(ov.target_key)}`, ov);
    }
  }

  const paidByTrip = new Map<string, number>();
  for (const py of payments) {
    const tripId = String(py.trip_id || "");
    if (!tripId) continue;
    if (String(py.verification_status || "").toLowerCase() === "rejected") continue;
    if (String(py.verification_status || "").toLowerCase() !== "verified") continue;
    paidByTrip.set(tripId, (paidByTrip.get(tripId) || 0) + Math.max(0, Number(py.amount_inr ?? 0)));
  }

  const bookingsByTrip = new Map<string, Array<{ category: string; vendorName: string; balancePayableInr: number }>>();
  for (const bk of bookings) {
    const tripId = String(bk.trip_id || "");
    if (!tripId) continue;
    const bal = Math.max(0, Number(bk.balance_payable_inr ?? 0));
    if (bal <= 0) continue;
    const list = bookingsByTrip.get(tripId) || [];
    list.push({
      category: String(bk.category || "Operations"),
      vendorName: String(bk.vendor_name || "Vendor"),
      balancePayableInr: bal,
    });
    bookingsByTrip.set(tripId, list);
  }

  const committedTrips: Array<Record<string, unknown>> = [];
  const pipelineTrips: Array<Record<string, unknown>> = [];

  for (const t of trips) {
    const startDate = typeof t.start_date === "string" ? t.start_date : null;
    const createdAt = typeof t.created_at === "string" ? t.created_at : null;
    if (!isTripInFy(startDate, createdAt, fy)) continue;

    const { bucket, displayStage } = classifyCashflowTripStage(
      typeof t.deal_stage === "string" ? t.deal_stage : null,
      typeof t.trip_status === "string" ? t.trip_status : null,
      typeof t.payment_status === "string" ? t.payment_status : null
    );
    if (bucket === "excluded") continue;

    const tripId = String(t.id);
    const cust = t.workspace_customers as { primary_name?: string } | null;
    const quotePrice = Number(t.quote_price ?? 0);
    const actualCost = Number(t.actual_cost ?? 0);
    const syncedClientDue = Math.max(0, Number(t.balance_due ?? 0));
    const amountReceivedInr = paidByTrip.get(tripId) ?? Math.max(0, quotePrice - syncedClientDue);
    const tripBookings = bookingsByTrip.get(tripId) || [];
    const syncedVendorDue = tripBookings.reduce((s, b) => s + b.balancePayableInr, 0);

    const zohoInvId = typeof t.zoho_invoice_id === "string" ? t.zoho_invoice_id : "";
    const paidGstItem = zohoInvId ? zohoPaidGst.byInvoiceId[zohoInvId] : undefined;
    const syncedGstDue = paidGstItem ? paidGstItem.outputGstInr : 0;

    const clientOv = overrideMap.get(`trip_client_due:${tripId}`);
    const vendorOv = overrideMap.get(`trip_vendor_due:${tripId}`);
    const forexOv = overrideMap.get(`trip_forex_covered:${tripId}`);
    const gstOv = overrideMap.get(`trip_gst_due:${tripId}`);
    const gstRemitted = overrideMap.get(`gst_remitted:${tripId}`);

    const clientDueInr = clientOv ? Number(clientOv.override_value_inr ?? 0) : syncedClientDue;
    const vendorDueInr = vendorOv ? Number(vendorOv.override_value_inr ?? 0) : syncedVendorDue;
    const forexCoveredInr = Math.min(
      vendorDueInr,
      Math.max(0, forexOv ? Number(forexOv.override_value_inr ?? 0) : 0)
    );
    const netVendorDueInr = Math.max(0, vendorDueInr - forexCoveredInr);
    const outputGstDueInr = gstRemitted
      ? 0
      : gstOv
        ? Number(gstOv.override_value_inr ?? 0)
        : syncedGstDue;

    const isUnsynced = !t.zoho_salesorder_id && !t.zoho_invoice_id;
    const bookingProbability = Number(t.booking_probability ?? 0);
    const estimatedNetInr = Math.max(0, quotePrice - actualCost);
    const projectedNetInr = computePipelineProjectedNet(quotePrice, actualCost, bookingProbability);

    const row = {
      id: tripId,
      dealReferenceId: String(t.deal_reference_id || tripId.slice(0, 8)),
      customerName: cust?.primary_name || "Traveller",
      destination: String(t.destination || "—"),
      startDate,
      displayStage,
      isUnsynced,
      zohoInvoiceNumber: typeof t.zoho_invoice_number === "string" ? t.zoho_invoice_number : null,
      quotePriceInr: quotePrice,
      amountReceivedInr,
      syncedClientDueInr: syncedClientDue,
      clientDueInr,
      hasClientOverride: Boolean(clientOv),
      syncedVendorDueInr: syncedVendorDue,
      vendorDueInr,
      forexCoveredInr,
      netVendorDueInr,
      hasVendorOverride: Boolean(vendorOv),
      syncedOutputGstInr: syncedGstDue,
      outputGstDueInr,
      hasGstOverride: Boolean(gstOv),
      isGstRemitted: Boolean(gstRemitted),
      bookingProbability,
      estimatedNetInr,
      projectedNetInr,
      categories: tripBookings,
    };

    if (bucket === "committed") {
      // Completed trips appear only if they still have open unpaid balances
      if (
        displayStage === "Completed" &&
        row.clientDueInr <= 0 &&
        row.vendorDueInr <= 0 &&
        row.outputGstDueInr <= 0
      ) {
        continue;
      }
      committedTrips.push(row);
    } else {
      pipelineTrips.push(row);
    }
  }

  const bankOv = overrideMap.get("bank_balance:primary");
  const effectiveBankBalanceInr = bankOv
    ? Number(bankOv.override_value_inr ?? 0)
    : zohoBank.bankBalanceInr;

  const totalForeseenExpensesInr = expenses.reduce((s, e) => s + Number(e.amount_inr ?? 0), 0);
  const confirmedClientDueInr = committedTrips.reduce((s, r) => s + Number(r.clientDueInr ?? 0), 0);
  const confirmedVendorDueInr = committedTrips.reduce((s, r) => s + Number(r.vendorDueInr ?? 0), 0);
  const confirmedVendorForexCoveredInr = committedTrips.reduce((s, r) => s + Number(r.forexCoveredInr ?? 0), 0);
  const pendingOutputGstInr = committedTrips.reduce((s, r) => s + Number(r.outputGstDueInr ?? 0), 0);
  const pipelineEstimatedNetInr = pipelineTrips.reduce((s, r) => s + Number(r.projectedNetInr ?? 0), 0);

  const kpis = computeCashflowKpis({
    effectiveBankBalanceInr,
    confirmedClientDueInr,
    confirmedVendorDueInr,
    confirmedVendorForexCoveredInr,
    pendingOutputGstInr,
    totalForeseenExpensesInr,
    pipelineEstimatedNetInr,
  });

  return NextResponse.json({
    ok: true,
    callerRole: caller.role,
    fy,
    tripsWarning,
    availableFys: getAvailableFyOptions(),
    zohoBank: {
      ...zohoBank,
      effectiveBankBalanceInr,
      hasOverride: Boolean(bankOv),
      overrideUpdatedBy: bankOv?.updated_by ?? null,
    },
    kpis: {
      ...kpis,
      confirmedClientDueInr,
      confirmedVendorDueInr,
      confirmedVendorForexCoveredInr,
      pendingOutputGstInr,
      totalForeseenExpensesInr,
      pipelineEstimatedNetInr,
    },
    expenses,
    reserves,
    committedTrips,
    pipelineTrips,
    comments,
    snapshots,
  });
}

export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) return unauthorized();
  if (!ADMIN_ONLY_ROLES.has(caller.role)) return forbidden();

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database configuration missing." }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(body.action || "");
  const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });

  // Comment & resolve/reopen actions allowed for both administrator and super_admin
  if (action === "add_comment") {
    const res = await fetch(`${config.projectUrl}/rest/v1/cashflow_comments`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        fy_code: String(body.fyCode || getDefaultFyCode()),
        entity_type: String(body.entityType || "expense"),
        entity_id: String(body.entityId || ""),
        parent_comment_id: body.parentCommentId || null,
        author_email: caller.email,
        author_role: caller.role,
        body: String(body.body || "").trim(),
      }),
    });
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to post comment." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  if (action === "toggle_resolve_comment") {
    const commentId = String(body.commentId || "");
    const resolved = Boolean(body.isResolved);
    const res = await fetch(
      `${config.projectUrl}/rest/v1/cashflow_comments?id=eq.${encodeURIComponent(commentId)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          is_resolved: resolved,
          resolved_by: resolved ? caller.email : null,
          resolved_at: resolved ? new Date().toISOString() : null,
        }),
      }
    );
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to update comment." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  // All financial mutations strictly require super_admin
  if (caller.role !== "super_admin") {
    return forbidden("Only Super Admin can modify cashflow figures.");
  }

  if (action === "upsert_expense") {
    const fyCode = String(body.fyCode || getDefaultFyCode());
    const entryMode = body.entryMode === "recurring" ? "recurring" : "flat";
    const monthlyRate = body.monthlyRate != null ? Number(body.monthlyRate) : null;
    const monthsRemaining = body.monthsRemaining != null ? Number(body.monthsRemaining) : null;
    const computedAmount =
      entryMode === "recurring" && monthlyRate != null && monthsRemaining != null
        ? Math.round(monthlyRate * monthsRemaining * 100) / 100
        : Number(body.amountInr ?? 0);

    const payload = {
      fy_code: fyCode,
      item_name: String(body.itemName || "").trim(),
      entry_mode: entryMode,
      monthly_rate: monthlyRate,
      months_remaining: monthsRemaining,
      amount_inr: computedAmount,
      actual_paid_inr: Number(body.actualPaidInr ?? 0),
      notes: typeof body.notes === "string" ? body.notes.trim() : null,
      created_by: caller.email,
      updated_at: new Date().toISOString(),
    };

    const url = body.id
      ? `${config.projectUrl}/rest/v1/cashflow_expenses?id=eq.${encodeURIComponent(String(body.id))}`
      : `${config.projectUrl}/rest/v1/cashflow_expenses`;
    const res = await fetch(url, {
      method: body.id ? "PATCH" : "POST",
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to save expense." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  if (action === "delete_expense") {
    const res = await fetch(
      `${config.projectUrl}/rest/v1/cashflow_expenses?id=eq.${encodeURIComponent(String(body.id || ""))}`,
      { method: "DELETE", headers }
    );
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to delete expense." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  if (action === "copy_recurring_to_next_fy") {
    const fromFy = parseFyWindow(String(body.fyCode || getDefaultFyCode()));
    const listRes = await fetch(
      `${config.projectUrl}/rest/v1/cashflow_expenses?fy_code=eq.${encodeURIComponent(fromFy.fyCode)}&entry_mode=eq.recurring`,
      { method: "GET", headers }
    );
    const rows = listRes.ok ? ((await listRes.json()) as Array<Record<string, unknown>>) : [];
    for (const r of rows) {
      const rate = Number(r.monthly_rate ?? 0);
      await fetch(`${config.projectUrl}/rest/v1/cashflow_expenses`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          fy_code: fromFy.nextFyCode,
          item_name: r.item_name,
          entry_mode: "recurring",
          monthly_rate: rate,
          months_remaining: 12,
          amount_inr: Math.round(rate * 12 * 100) / 100,
          actual_paid_inr: 0,
          notes: r.notes,
          created_by: caller.email,
        }),
      });
    }
    return NextResponse.json({ ok: true, copiedCount: rows.length, targetFy: fromFy.nextFyCode });
  }

  if (action === "upsert_reserve") {
    const entryType =
      body.entryType === "partner_advance"
        ? "partner_advance"
        : body.entryType === "forex_card"
          ? "forex_card"
          : "fd";
    const payload = {
      fy_code: String(body.fyCode || getDefaultFyCode()),
      entry_type: entryType,
      partner_name: entryType === "partner_advance" && typeof body.partnerName === "string" ? body.partnerName.trim() : null,
      amount_inr: Number(body.amountInr ?? 0),
      notes: typeof body.notes === "string" ? body.notes.trim() : null,
      updated_at: new Date().toISOString(),
    };
    const url = body.id
      ? `${config.projectUrl}/rest/v1/cashflow_reserves?id=eq.${encodeURIComponent(String(body.id))}`
      : `${config.projectUrl}/rest/v1/cashflow_reserves`;
    const res = await fetch(url, {
      method: body.id ? "PATCH" : "POST",
      headers,
      body: JSON.stringify(payload),
    });
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to save reserve." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  if (action === "delete_reserve") {
    const res = await fetch(
      `${config.projectUrl}/rest/v1/cashflow_reserves?id=eq.${encodeURIComponent(String(body.id || ""))}`,
      { method: "DELETE", headers }
    );
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to delete reserve." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  if (action === "set_override") {
    const res = await fetch(`${config.projectUrl}/rest/v1/cashflow_overrides?on_conflict=fy_code,scope,target_key`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        fy_code: String(body.fyCode || getDefaultFyCode()),
        scope: String(body.scope || ""),
        target_key: String(body.targetKey || ""),
        synced_value_inr: Number(body.syncedValueInr ?? 0),
        override_value_inr: Number(body.overrideValueInr ?? 0),
        is_active: true,
        updated_by: caller.email,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to save override." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  if (action === "reset_override") {
    const fyCode = String(body.fyCode || getDefaultFyCode());
    const scope = String(body.scope || "");
    const targetKey = String(body.targetKey || "");
    const res = await fetch(
      `${config.projectUrl}/rest/v1/cashflow_overrides?fy_code=eq.${encodeURIComponent(fyCode)}&scope=eq.${encodeURIComponent(scope)}&target_key=eq.${encodeURIComponent(targetKey)}`,
      { method: "DELETE", headers }
    );
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to reset override." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  if (action === "save_snapshot") {
    const res = await fetch(`${config.projectUrl}/rest/v1/cashflow_snapshots`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        fy_code: String(body.fyCode || getDefaultFyCode()),
        label: String(body.label || `Snapshot ${new Date().toISOString().slice(0, 10)}`),
        snapshot_payload: body.payload || {},
        created_by: caller.email,
      }),
    });
    if (!res.ok) return NextResponse.json({ ok: false, message: "Failed to save snapshot." }, { status: 502 });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ ok: false, message: "Unsupported action." }, { status: 400 });
}
