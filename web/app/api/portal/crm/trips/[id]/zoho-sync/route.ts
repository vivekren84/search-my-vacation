import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { checkDeskUserTripOwnership, DIRECT_FINANCIAL_ROLES, getAdminHeaders, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { deriveBillNumberFromPo, enqueueZohoSyncJob, zohoBooksRequest } from "@/lib/zoho/books-client";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    action?: "issue_quote" | "convert_sales_order" | "convert_invoice" | "issue_po" | "create_bill";
    quoteExpiryDate?: string;
    bookingId?: string;
    billNumber?: string;
    splitIndex?: number;
  };

  if (!body.action) {
    return NextResponse.json({ ok: false, message: "action is required" }, { status: 400 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const tripRes = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}&select=*,workspace_customers(*)&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  if (!tripRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to load trip" }, { status: 500 });
  }
  const trips = (await tripRes.json()) as Array<Record<string, unknown>>;
  const trip = trips[0];
  if (!trip) {
    return NextResponse.json({ ok: false, message: "Trip not found" }, { status: 404 });
  }
  const ownershipBlock = checkDeskUserTripOwnership({
    caller,
    existingLeadOwnerId: (trip.lead_owner_id as string | null) ?? null,
  });
  if (ownershipBlock) return ownershipBlock;

  // CRM-17-13 Guardrail: Never fire outbound SO/INV creation for already-reconciled Zoho deals
  if (
    trip.sync_source === "reconciliation_import" &&
    (body.action === "convert_sales_order" || body.action === "convert_invoice") &&
    (trip.zoho_salesorder_id || trip.zoho_invoice_id)
  ) {
    return NextResponse.json({
      ok: true,
      suppressed: true,
      message: "Outbound Zoho creation suppressed: deal was imported via CRM-17-13 Reconciliation with existing Zoho records.",
    });
  }

  const cust = trip.workspace_customers as Record<string, unknown> | null;
  const dealRef = String(trip.deal_reference_id || "");
  const quotePrice = Number(trip.quote_price ?? 0);

  // 1. Issue Quote with Expiry -> Zoho Estimate (QT-XXXXX)
  if (body.action === "issue_quote") {
    const expiryDate = body.quoteExpiryDate || (typeof trip.quote_expiry_date === "string" ? trip.quote_expiry_date : "");
    if (!expiryDate) {
      return NextResponse.json({ ok: false, message: "quoteExpiryDate is required to issue a Zoho Quote." }, { status: 400 });
    }

    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        quote_expiry_date: expiryDate,
        quote_status: "Sent",
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    });

    // Upsert Zoho Customer Contact if needed
    let zohoCustId = typeof cust?.zoho_customer_id === "string" ? cust.zoho_customer_id : "";
    if (!zohoCustId && cust) {
      const custSync = await zohoBooksRequest<{ contact?: { contact_id?: string } }>("POST", "/contacts", {
        contact_name: String(cust.primary_name || "SMV Traveller"),
        contact_type: "customer",
        phone: cust.primary_mobile || undefined,
        email: cust.primary_email || undefined,
      });
      if (custSync.ok && custSync.data?.contact?.contact_id) {
        zohoCustId = custSync.data.contact.contact_id;
        await fetch(`${config.projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(String(cust.id))}`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({ zoho_customer_id: zohoCustId }),
          signal: AbortSignal.timeout(4000),
        });
      }
    }

    const payload = {
      customer_id: zohoCustId || undefined,
      reference_number: dealRef,
      expiry_date: expiryDate,
      line_items: [
        {
          name: `All-In Curated Land Journey — ${String(trip.destination || "")} (${dealRef})`,
          description:
            "Consolidated curated stays, meal plans, private ground transport, driver allowances, tolls & 24×7 concierge. (Indicative flights/train booked at actuals).",
          rate: quotePrice,
          quantity: 1,
        },
      ],
    };

    const estRes = await zohoBooksRequest<{ estimate?: { estimate_id?: string; estimate_number?: string } }>(
      "POST",
      "/estimates",
      payload
    );

    await enqueueZohoSyncJob({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      idempotencyKey: `estimate-${id}-${expiryDate}`,
      entityType: "estimate",
      entityId: id,
      tripId: id,
      payload,
      status: estRes.ok ? "succeeded" : estRes.dryRun ? "pending" : "failed",
      lastError: estRes.error || null,
      zohoResponse: estRes.data || null,
    });

    if (estRes.ok && estRes.data?.estimate?.estimate_id) {
      await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          zoho_estimate_id: estRes.data.estimate.estimate_id,
          zoho_estimate_number: estRes.data.estimate.estimate_number || null,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(4000),
      });
    }

    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: id,
      eventType: "ZOHO_QUOTE_ISSUED",
      actorId: caller.userId,
      actorName: caller.displayName || caller.email,
      comment: estRes.ok
        ? `Issued Zoho Quote ${estRes.data?.estimate?.estimate_number || ""} (Expires ${expiryDate}).`
        : `Queued Zoho Quote (Expires ${expiryDate}) — ${estRes.error || "pending Zoho credentials"}.`,
    });

    return NextResponse.json({
      ok: true,
      dryRun: Boolean(estRes.dryRun),
      estimateNumber: estRes.data?.estimate?.estimate_number || null,
      message: estRes.ok
        ? `Zoho Quote ${estRes.data?.estimate?.estimate_number} created.`
        : "Quote expiry saved & Zoho sync queued (configure Zoho env vars for live push).",
    });
  }

  // 2. Booked/Won -> Sales Order (SO-XXXXX)
  if (body.action === "convert_sales_order") {
    const estId = typeof trip.zoho_estimate_id === "string" ? trip.zoho_estimate_id : "";
    const soRes = estId
      ? await zohoBooksRequest<{ salesorder?: { salesorder_id?: string; salesorder_number?: string } }>(
          "POST",
          `/salesorders/fromestimate?estimate_id=${encodeURIComponent(estId)}`,
          { reference_number: dealRef }
        )
      : { ok: false, dryRun: true, error: "No zoho_estimate_id linked yet; queued Sales Order." };

    await enqueueZohoSyncJob({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      idempotencyKey: `salesorder-${id}`,
      entityType: "salesorder",
      entityId: id,
      tripId: id,
      payload: { estimate_id: estId, reference_number: dealRef },
      status: soRes.ok ? "succeeded" : soRes.dryRun ? "pending" : "failed",
      lastError: soRes.error || null,
      zohoResponse: ("data" in soRes && soRes.data) || null,
    });

    if (soRes.ok && "data" in soRes && soRes.data?.salesorder?.salesorder_id) {
      await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          quote_status: "Accepted",
          zoho_salesorder_id: soRes.data.salesorder.salesorder_id,
          zoho_salesorder_number: soRes.data.salesorder.salesorder_number || null,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(4000),
      });
    }

    return NextResponse.json({
      ok: true,
      dryRun: Boolean("dryRun" in soRes && soRes.dryRun),
      salesOrderNumber: ("data" in soRes && soRes.data?.salesorder?.salesorder_number) || null,
      message: soRes.ok
        ? `Zoho Sales Order ${("data" in soRes && soRes.data?.salesorder?.salesorder_number) || ""} created.`
        : "Sales Order sync queued.",
    });
  }

  // 3. Full Payment (balance_due <= 0) -> Tax Invoice (INV-XXXXX) with 5% Margin GST + Customer Payment
  if (body.action === "convert_invoice") {
    const balanceDue = Number(trip.balance_due ?? 0);
    if (balanceDue > 0) {
      return NextResponse.json(
        { ok: false, message: `Full payment required before Tax Invoice generation (Balance Due: ₹${balanceDue}).` },
        { status: 400 }
      );
    }

    const soId = typeof trip.zoho_salesorder_id === "string" ? trip.zoho_salesorder_id : "";
    const invRes = soId
      ? await zohoBooksRequest<{ invoice?: { invoice_id?: string; invoice_number?: string } }>(
          "POST",
          `/invoices/fromsalesorder?salesorder_id=${encodeURIComponent(soId)}`,
          { reference_number: dealRef }
        )
      : { ok: false, dryRun: true, error: "No zoho_salesorder_id linked yet; queued Tax Invoice." };

    await enqueueZohoSyncJob({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      idempotencyKey: `invoice-${id}`,
      entityType: "invoice",
      entityId: id,
      tripId: id,
      payload: { salesorder_id: soId, reference_number: dealRef, gst_amount: trip.gst_amount ?? 0 },
      status: invRes.ok ? "succeeded" : invRes.dryRun ? "pending" : "failed",
      lastError: invRes.error || null,
      zohoResponse: ("data" in invRes && invRes.data) || null,
    });

    if (invRes.ok && "data" in invRes && invRes.data?.invoice?.invoice_id) {
      await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          zoho_invoice_id: invRes.data.invoice.invoice_id,
          zoho_invoice_number: invRes.data.invoice.invoice_number || null,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(4000),
      });
    }

    return NextResponse.json({
      ok: true,
      dryRun: Boolean("dryRun" in invRes && invRes.dryRun),
      invoiceNumber: ("data" in invRes && invRes.data?.invoice?.invoice_number) || null,
      message: invRes.ok
        ? `Zoho Tax Invoice ${("data" in invRes && invRes.data?.invoice?.invoice_number) || ""} generated.`
        : "Tax Invoice sync queued.",
    });
  }

  // 4 & 5. Vendor PO (PO-00332) & Vendor Bill (BI-00332) — Privilege User+ only
  if (body.action === "issue_po" || body.action === "create_bill") {
    if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
      return NextResponse.json({ ok: false, message: "Vendor PO/Bill actions restricted to Privilege User or above." }, { status: 403 });
    }
    if (!body.bookingId) {
      return NextResponse.json({ ok: false, message: "bookingId is required" }, { status: 400 });
    }

    const bkRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trip_bookings?id=eq.${encodeURIComponent(body.bookingId)}&trip_id=eq.${encodeURIComponent(id)}&select=*,workspace_vendors(*)&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const bookings = bkRes.ok ? ((await bkRes.json()) as Array<Record<string, unknown>>) : [];
    const bk = bookings[0];
    if (!bk) {
      return NextResponse.json({ ok: false, message: "Booking line item not found" }, { status: 404 });
    }

    const vendor = bk.workspace_vendors as Record<string, unknown> | null;
    if (body.action === "issue_po") {
      const netCost = Number(bk.inr_equivalent ?? bk.contracted_net_cost ?? 0);
      if (netCost <= 0) {
        return NextResponse.json({ ok: false, message: "Set contracted net cost (> ₹0) before issuing a PO." }, { status: 400 });
      }
      const poPayload = {
        vendor_id: vendor?.zoho_contact_id || undefined,
        reference_number: dealRef,
        line_items: [
          {
            name: String(bk.client_facing_title || "Vendor Arrangement"),
            rate: netCost,
            quantity: 1,
          },
        ],
      };
      const poRes = await zohoBooksRequest<{ purchaseorder?: { purchaseorder_id?: string; purchaseorder_number?: string } }>(
        "POST",
        "/purchaseorders",
        poPayload
      );
      await enqueueZohoSyncJob({
        projectUrl: config.projectUrl,
        secretKey: config.secretKey,
        idempotencyKey: `po-${body.bookingId}`,
        entityType: "purchaseorder",
        entityId: body.bookingId,
        tripId: id,
        payload: poPayload,
        status: poRes.ok ? "succeeded" : poRes.dryRun ? "pending" : "failed",
        lastError: poRes.error || null,
        zohoResponse: poRes.data || null,
      });

      if (poRes.ok && poRes.data?.purchaseorder?.purchaseorder_id) {
        await fetch(`${config.projectUrl}/rest/v1/workspace_trip_bookings?id=eq.${encodeURIComponent(body.bookingId)}`, {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            zoho_po_id: poRes.data.purchaseorder.purchaseorder_id,
            zoho_po_number: poRes.data.purchaseorder.purchaseorder_number || null,
            updated_at: new Date().toISOString(),
          }),
          signal: AbortSignal.timeout(4000),
        });
      }

      return NextResponse.json({
        ok: true,
        dryRun: Boolean(poRes.dryRun),
        poNumber: poRes.data?.purchaseorder?.purchaseorder_number || null,
        message: poRes.ok
          ? `Issued Zoho PO ${poRes.data?.purchaseorder?.purchaseorder_number}.`
          : "Zoho Purchase Order sync queued.",
      });
    }

    // create_bill: Auto-derive BI-XXXXX from PO-XXXXX unless overridden
    const poNumber = typeof bk.zoho_po_number === "string" ? bk.zoho_po_number : "PO-00000";
    const derivedBillNumber = body.billNumber?.trim() || deriveBillNumberFromPo(poNumber, body.splitIndex);
    const billPayload = {
      vendor_id: vendor?.zoho_contact_id || undefined,
      bill_number: derivedBillNumber,
      reference_number: dealRef,
      purchaseorder_ids: bk.zoho_po_id ? [String(bk.zoho_po_id)] : undefined,
      line_items: [
        {
          name: String(bk.client_facing_title || "Vendor Arrangement"),
          rate: Number(bk.inr_equivalent ?? bk.contracted_net_cost ?? 0),
          quantity: 1,
        },
      ],
    };

    const billRes = await zohoBooksRequest<{ bill?: { bill_id?: string; bill_number?: string } }>(
      "POST",
      "/bills",
      billPayload
    );
    await enqueueZohoSyncJob({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      idempotencyKey: `bill-${body.bookingId}-${derivedBillNumber}`,
      entityType: "bill",
      entityId: body.bookingId,
      tripId: id,
      payload: billPayload,
      status: billRes.ok ? "succeeded" : billRes.dryRun ? "pending" : "failed",
      lastError: billRes.error || null,
      zohoResponse: billRes.data || null,
    });

    await fetch(`${config.projectUrl}/rest/v1/workspace_trip_bookings?id=eq.${encodeURIComponent(body.bookingId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        zoho_bill_id: billRes.data?.bill?.bill_id || null,
        zoho_bill_number: billRes.data?.bill?.bill_number || derivedBillNumber,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    });

    return NextResponse.json({
      ok: true,
      dryRun: Boolean(billRes.dryRun),
      billNumber: billRes.data?.bill?.bill_number || derivedBillNumber,
      message: billRes.ok
        ? `Recorded Zoho Vendor Bill ${billRes.data?.bill?.bill_number || derivedBillNumber}.`
        : `Vendor Bill ${derivedBillNumber} saved & Zoho sync queued.`,
    });
  }

  return NextResponse.json({ ok: false, message: "Unsupported action" }, { status: 400 });
}
