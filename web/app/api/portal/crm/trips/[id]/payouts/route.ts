import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { DIRECT_FINANCIAL_ROLES, getAdminHeaders, logTripEvent, noStoreJson, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

async function recomputeBookingSettlement(
  projectUrl: string,
  headers: Record<string, string>,
  bookingId: string
) {
  const [bookRes, payRes] = await Promise.all([
    fetch(
      `${projectUrl}/rest/v1/workspace_trip_bookings?id=eq.${encodeURIComponent(bookingId)}&select=id,inr_equivalent,contracted_net_cost&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    ),
    fetch(
      `${projectUrl}/rest/v1/workspace_vendor_payouts?booking_id=eq.${encodeURIComponent(bookingId)}&select=amount_inr,payout_status`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    ),
  ]);
  if (!bookRes.ok || !payRes.ok) return;
  const books = (await bookRes.json()) as Array<{ inr_equivalent?: number | null; contracted_net_cost?: number | null }>;
  const payouts = (await payRes.json()) as Array<{ amount_inr?: number; payout_status?: string }>;
  const booking = books[0];
  if (!booking) return;

  const totalCost = Number(booking.inr_equivalent ?? booking.contracted_net_cost ?? 0);
  const totalPaid = payouts
    .filter((p) => p.payout_status === "Paid")
    .reduce((sum, p) => sum + Number(p.amount_inr ?? 0), 0);
  const balance = Math.max(0, totalCost - totalPaid);
  const settlementStatus =
    totalCost > 0 && balance <= 0 ? "Settled" : totalPaid > 0 ? "Partially Paid" : "Unpaid";

  await fetch(`${projectUrl}/rest/v1/workspace_trip_bookings?id=eq.${encodeURIComponent(bookingId)}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({
      total_paid_inr: totalPaid,
      balance_payable_inr: balance,
      settlement_status: settlementStatus,
      updated_at: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(4000),
  });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return noStoreJson({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
    return noStoreJson({ ok: false, message: "Financial access restricted to Privilege User or above" }, { status: 403 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const headers = getAdminHeaders(config.secretKey);

  const [bookingsRes, payoutsRes, vendorsRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trip_bookings?trip_id=eq.${encodeURIComponent(id)}&select=id,trip_id,vendor_id,category,booking_type,client_facing_title,vendor_name,contracted_net_cost,inr_equivalent,amount_paid_inr,balance_payable_inr,payable_status,booking_status,confirmation_ref,start_date,end_date,zoho_po_id,zoho_po_number,zoho_bill_id,zoho_bill_number,created_at&order=start_date.asc.nullslast`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_vendor_payouts?trip_id=eq.${encodeURIComponent(id)}&select=id,trip_id,booking_id,vendor_id,tranche_label,amount_inr,due_date,paid_at,status,payment_mode,reference_number,zoho_po_id,zoho_po_number,zoho_bill_id,zoho_bill_number,created_at&order=due_date.asc`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_vendors?select=id,vendor_name,gst_number,zoho_contact_id&order=vendor_name.asc&limit=300`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
  ]);

  const bookings = bookingsRes.ok ? await bookingsRes.json() : [];
  const payouts = payoutsRes.ok ? await payoutsRes.json() : [];
  const vendors = vendorsRes.ok ? await vendorsRes.json() : [];

  return noStoreJson({ ok: true, bookings, payouts, vendors });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return noStoreJson({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
    return noStoreJson({ ok: false, message: "Financial access restricted" }, { status: 403 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    action?: "update_booking_cost" | "add_tranche";
    bookingId?: string;
    vendorId?: string | null;
    contractedNetCost?: number;
    currency?: string;
    inrEquivalent?: number;
    trancheLabel?: string;
    amountInr?: number;
    dueDate?: string;
    paidDate?: string | null;
    paymentMode?: string | null;
    utrReference?: string | null;
    payoutStatus?: "Scheduled" | "Paid" | "Overdue";
  };

  const headers = getAdminHeaders(config.secretKey);

  if (body.action === "update_booking_cost") {
    if (!body.bookingId) {
      return noStoreJson({ ok: false, message: "bookingId is required" }, { status: 400 });
    }
    const net = Math.max(0, Number(body.contractedNetCost ?? 0));
    const inr = Math.max(0, Number(body.inrEquivalent ?? net));
    const res = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trip_bookings?id=eq.${encodeURIComponent(body.bookingId)}&trip_id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          vendor_id: body.vendorId || null,
          contracted_net_cost: net,
          currency: body.currency || "INR",
          inr_equivalent: inr,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) {
      return noStoreJson({ ok: false, message: "Failed to update booking cost" }, { status: 500 });
    }
    await recomputeBookingSettlement(config.projectUrl, headers, body.bookingId);
    return noStoreJson({ ok: true });
  }

  if (body.action === "add_tranche") {
    if (!body.bookingId || !body.trancheLabel || !body.dueDate || !body.amountInr) {
      return noStoreJson(
        { ok: false, message: "bookingId, trancheLabel, amountInr, and dueDate are required" },
        { status: 400 }
      );
    }
    const ins = await fetch(`${config.projectUrl}/rest/v1/workspace_vendor_payouts`, {
      method: "POST",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({
        booking_id: body.bookingId,
        trip_id: id,
        tranche_label: body.trancheLabel.trim(),
        amount_inr: Math.max(0, Number(body.amountInr)),
        due_date: body.dueDate,
        paid_date: body.payoutStatus === "Paid" ? body.paidDate || new Date().toISOString().slice(0, 10) : null,
        payment_mode: body.paymentMode || null,
        utr_reference: body.utrReference || null,
        payout_status: body.payoutStatus || "Scheduled",
        recorded_by: caller.userId ?? null,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!ins.ok) {
      return noStoreJson({ ok: false, message: "Failed to add vendor payout tranche" }, { status: 500 });
    }
    await recomputeBookingSettlement(config.projectUrl, headers, body.bookingId);
    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: id,
      eventType: "VENDOR_PAYOUT_RECORDED",
      actorId: caller.userId,
      actorName: caller.displayName || caller.email,
      comment: `Added vendor payout tranche "${body.trancheLabel}" (₹${body.amountInr}, Due ${body.dueDate}, Status: ${body.payoutStatus || "Scheduled"}).`,
    });
    const created = await ins.json();
    return noStoreJson({ ok: true, payout: created[0] ?? null });
  }

  return noStoreJson({ ok: false, message: "Unsupported action" }, { status: 400 });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return noStoreJson({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
    return noStoreJson({ ok: false, message: "Financial access restricted" }, { status: 403 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    payoutId?: string;
    bookingId?: string;
    payoutStatus?: "Scheduled" | "Paid" | "Overdue";
    paidDate?: string;
    paymentMode?: string;
    utrReference?: string;
  };

  if (!body.payoutId || !body.bookingId) {
    return noStoreJson({ ok: false, message: "payoutId and bookingId are required" }, { status: 400 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_vendor_payouts?id=eq.${encodeURIComponent(body.payoutId)}&trip_id=eq.${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        payout_status: body.payoutStatus || "Paid",
        paid_date: body.paidDate || new Date().toISOString().slice(0, 10),
        payment_mode: body.paymentMode || "NEFT/RTGS",
        utr_reference: body.utrReference || null,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!res.ok) {
    return noStoreJson({ ok: false, message: "Failed to update payout tranche" }, { status: 500 });
  }

  await recomputeBookingSettlement(config.projectUrl, headers, body.bookingId);
  return noStoreJson({ ok: true });
}
