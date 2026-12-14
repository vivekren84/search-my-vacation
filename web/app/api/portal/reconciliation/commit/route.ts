import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { ADMIN_ONLY_ROLES, getAdminHeaders, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import {
  isVerificationAccountEmail,
  type ConfirmationGateItem,
  type ReadyTripPreview,
} from "@/lib/portal/reconciliation-engine";

export const runtime = "nodejs";

interface CommitPayload {
  readyToSync?: ReadyTripPreview[];
  needsConfirmation?: ConfirmationGateItem[];
  siteTripsWithoutZoho?: ReadyTripPreview[];
  unpairedZohoDocs?: ConfirmationGateItem[];
  confirmedMappings?: Record<string, { targetTripKey: string }>;
  skippedUids?: string[];
  ignoredUids?: string[];
  createDealsForUnpaired?: string[];
  advisorAssignments?: Record<string, string>;
  includeSiteTripsWithoutZoho?: string[];
}

export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_ONLY_ROLES.has(caller.role)) {
    return NextResponse.json(
      { ok: false, message: "Reconciliation commit restricted to Super Admin & Administrator." },
      { status: 403 }
    );
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as CommitPayload;
  const needsConf = Array.isArray(body.needsConfirmation) ? body.needsConfirmation : [];
  const confirmedMappings = body.confirmedMappings || {};
  const skippedSet = new Set(Array.isArray(body.skippedUids) ? body.skippedUids : []);

  // Mandatory Server-Side Confirmation Gate Enforcement
  for (const item of needsConf) {
    const isSkipped = skippedSet.has(item.uid);
    const mapping = confirmedMappings[item.uid];
    if (!isSkipped && (!mapping || !mapping.targetTripKey)) {
      return NextResponse.json(
        {
          ok: false,
          message: `Unresolved confirmation gate item: ${item.sourceDocNumber} (${item.conflictReason}). Confirm or skip all items before committing.`,
        },
        { status: 400 }
      );
    }
  }

  const headers = getAdminHeaders(config.secretKey);
  const todayIso = new Date().toISOString().slice(0, 10);
  const tripsToProcess: ReadyTripPreview[] = [
    ...(Array.isArray(body.readyToSync) ? body.readyToSync : []),
    ...(Array.isArray(body.siteTripsWithoutZoho)
      ? body.siteTripsWithoutZoho.filter((s) =>
          (body.includeSiteTripsWithoutZoho || []).includes(s.tripKey)
        )
      : []),
  ];

  const committedDeals: Array<{ tripId: string; dealReferenceId: string; stage: string }> = [];
  const tripIdByKey = new Map<string, string>();
  let paymentsInserted = 0;
  let payablesInserted = 0;
  let manuallyLinkedCount = 0;
  const dbErrors: string[] = [];

  for (const item of tripsToProcess) {
    // Hard Guardrail: Never ingest aanandhkumar@gmail.com
    if (isVerificationAccountEmail(item.email)) continue;

    // 1. Resolve or Upsert workspace_customers
    let customerId = item.existingCustomerId;
    if (!customerId) {
      const custRes = await fetch(`${config.projectUrl}/rest/v1/workspace_customers`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({
          primary_name: item.travellerName,
          primary_mobile: item.mobileE164 || null,
          primary_email: item.email || null,
          zoho_synced: Boolean(item.zohoInvoiceId || item.zohoSalesOrderId),
          needs_contact_enrichment: !item.mobileE164,
          metadata: { source: "reconciliation_import" },
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (custRes.ok) {
        const createdCust = (await custRes.json()) as Array<{ id: string }>;
        customerId = createdCust[0]?.id ?? null;
      }
    }
    if (!customerId) continue;

    // Determine stage: In Travel if active today, else Booked/Won
    const isInTravel =
      Boolean(item.travelStartDate && item.travelEndDate) &&
      item.travelStartDate! <= todayIso &&
      todayIso <= item.travelEndDate!;
    const targetStage = isInTravel ? "In Travel" : "Booked/Won";
    const tripStatus = isInTravel ? "In Progress" : "To Start";
    const leadOwnerId = body.advisorAssignments?.[item.tripKey] || caller.userId || null;

    let tripId = item.existingTripId;
    let dealRef = item.existingDealRef || "";

    if (tripId) {
      const patchRes = await fetch(
        `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`,
        {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            sync_source: "reconciliation_import",
            deal_stage: targetStage,
            trip_status: tripStatus,
            payment_status: item.balanceDue <= 0 && item.amountPaid > 0 ? "Won" : "In Progress",
            zoho_estimate_id: item.zohoEstimateId,
            zoho_estimate_number: item.zohoEstimateNumber,
            zoho_salesorder_id: item.zohoSalesOrderId,
            zoho_salesorder_number: item.zohoSalesOrderNumber,
            zoho_invoice_id: item.zohoInvoiceId,
            zoho_invoice_number: item.zohoInvoiceNumber,
            land_journey_total: item.buckets.landJourneyTotal,
            flights_train_total: item.buckets.flightsTrainTotal,
            gross_margin_amount: item.buckets.grossMarginAmount,
            gst_amount: item.buckets.gstAmount,
            quote_price: item.buckets.totalQuoteAmount || undefined,
            profit: item.buckets.grossMarginAmount,
            updated_at: new Date().toISOString(),
          }),
          signal: AbortSignal.timeout(5000),
        }
      ).catch(() => null);
      if (!patchRes || !patchRes.ok) {
        const errTxt = patchRes ? await patchRes.text().catch(() => "") : "Network error";
        dbErrors.push(`Trip update failed for ${dealRef || tripId}: ${errTxt || patchRes?.status}`);
        continue;
      }
    } else {
      const insTrip = await fetch(`${config.projectUrl}/rest/v1/workspace_trips`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({
          customer_id: customerId,
          deal_channel: "DIRECT",
          lead_owner_id: leadOwnerId,
          destination: item.destination,
          travel_year: item.travelStartDate
            ? Number(item.travelStartDate.slice(0, 4))
            : new Date().getFullYear(),
          travel_month: item.travelMonth || null,
          start_date: item.travelStartDate || null,
          end_date: item.travelEndDate || null,
          travel_party_type: "Family",
          pax_adults: item.paxAdults,
          pax_children: item.paxChildren,
          deal_stage: targetStage,
          payment_status: item.balanceDue <= 0 && item.amountPaid > 0 ? "Won" : "In Progress",
          trip_status: tripStatus,
          sync_source: "reconciliation_import",
          zoho_estimate_id: item.zohoEstimateId,
          zoho_estimate_number: item.zohoEstimateNumber,
          zoho_salesorder_id: item.zohoSalesOrderId,
          zoho_salesorder_number: item.zohoSalesOrderNumber,
          zoho_invoice_id: item.zohoInvoiceId,
          zoho_invoice_number: item.zohoInvoiceNumber,
          land_journey_total: item.buckets.landJourneyTotal,
          flights_train_total: item.buckets.flightsTrainTotal,
          gross_margin_amount: item.buckets.grossMarginAmount,
          gst_amount: item.buckets.gstAmount,
          quote_price: item.buckets.totalQuoteAmount,
          profit: item.buckets.grossMarginAmount,
          follow_up_date: item.balanceDue > 0 ? todayIso : null,
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      if (insTrip?.ok) {
        const created = (await insTrip.json()) as Array<{ id: string; deal_reference_id: string }>;
        tripId = created[0]?.id ?? null;
        dealRef = created[0]?.deal_reference_id ?? "";
      } else {
        const errTxt = insTrip ? await insTrip.text().catch(() => "") : "Network error";
        dbErrors.push(`Trip insert failed for ${item.travellerName}: ${errTxt || insTrip?.status}`);
      }
    }

    if (!tripId) continue;
    tripIdByKey.set(item.tripKey, tripId);
    committedDeals.push({ tripId, dealReferenceId: dealRef, stage: targetStage });

    // 2. Link website journey_passport_leads.crm_deal_id
    if (item.sourceLeadId) {
      await fetch(
        `${config.projectUrl}/rest/v1/journey_passport_leads?id=eq.${encodeURIComponent(item.sourceLeadId)}`,
        {
          method: "PATCH",
          headers,
          body: JSON.stringify({
            crm_deal_id: tripId,
            reconciled_at: new Date().toISOString(),
          }),
          signal: AbortSignal.timeout(4000),
        }
      ).catch(() => {});
    }

    // 3. Idempotent Client Payments (keyed on zoho_payment_id)
    for (const p of item.payments || []) {
      if (!p.zohoPaymentId) continue;
      const pRes = await fetch(`${config.projectUrl}/rest/v1/workspace_trip_payments`, {
        method: "POST",
        headers: { ...headers, Prefer: "resolution=ignore-duplicates" },
        body: JSON.stringify({
          trip_id: tripId,
          tranche_label: p.referenceNumber ? `Zoho Payment (${p.referenceNumber})` : "Zoho Receipt",
          amount_inr: p.amount,
          payment_date: p.date,
          payment_mode: p.paymentMode || "Bank Transfer",
          utr_reference: p.referenceNumber || null,
          zoho_payment_id: p.zohoPaymentId,
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);
      if (pRes?.ok) paymentsInserted++;
    }

    // 4. Idempotent Vendor Bookings & Payouts (CRM-17-06)
    for (const v of item.vendorLines || []) {
      const bkRes = await fetch(`${config.projectUrl}/rest/v1/workspace_trip_bookings`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation,resolution=ignore-duplicates" },
        body: JSON.stringify({
          trip_id: tripId,
          booking_type: "Stay",
          client_facing_title: v.description || "Curated Arrangement",
          internal_vendor_dmc: v.vendorName,
          booking_status: "Confirmed",
          contracted_net_cost: v.taxInclusiveAmount,
          inr_equivalent: v.taxInclusiveAmount,
          total_paid_inr: v.payableStatus === "paid" ? v.taxInclusiveAmount : 0,
          balance_payable_inr: v.payableStatus === "paid" ? 0 : v.taxInclusiveAmount,
          settlement_status: v.payableStatus === "paid" ? "Settled" : "Unpaid",
          zoho_po_id: v.linkedPoId,
          zoho_po_number: v.linkedPoNumber,
          zoho_po_line_item_id: v.linkedPoLineItemId,
          zoho_bill_id: v.sourceDocType === "BI" ? v.sourceDocId : null,
          zoho_bill_number: v.sourceDocType === "BI" ? v.sourceDocNumber : null,
          zoho_bill_line_item_id: v.sourceDocType === "BI" ? v.lineItemId : null,
          allocation_scope: v.allocationScope,
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);

      const bkRows = bkRes?.ok ? ((await bkRes.json().catch(() => [])) as Array<{ id: string }>) : [];
      if (bkRows[0]?.id) {
        const payOutRes = await fetch(`${config.projectUrl}/rest/v1/workspace_vendor_payouts`, {
          method: "POST",
          headers: { ...headers, Prefer: "resolution=ignore-duplicates" },
          body: JSON.stringify({
            booking_id: bkRows[0].id,
            trip_id: tripId,
            tranche_label: `${v.sourceDocNumber} — ${v.vendorName}`,
            amount_inr: v.taxInclusiveAmount,
            due_date: v.dueDate || todayIso,
            payout_status:
              v.payableStatus === "paid"
                ? "Paid"
                : v.payableStatus === "overdue"
                  ? "Overdue"
                  : "Scheduled",
            zoho_po_id: v.linkedPoId,
            zoho_po_number: v.linkedPoNumber,
            zoho_bill_id: v.sourceDocType === "BI" ? v.sourceDocId : null,
            zoho_bill_number: v.sourceDocType === "BI" ? v.sourceDocNumber : null,
            zoho_bill_line_item_id: v.sourceDocType === "BI" ? v.lineItemId : null,
            allocation_scope: v.allocationScope,
          }),
          signal: AbortSignal.timeout(4000),
        }).catch(() => null);
        if (payOutRes?.ok) payablesInserted++;
      }
    }

    // 5. Log immutable reconciliation_imported audit event
    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId,
      eventType: "reconciliation_imported",
      actorId: caller.userId,
      actorName: caller.displayName || caller.email,
      comment: `Imported via CRM-17-13 Reconciliation Wizard (${item.zohoInvoiceNumber || item.zohoSalesOrderNumber || "Site Booking"}). Pre-departure checklist & open balance/bill tasks queued in CRM-17-09.`,
      newState: {
        sync_source: "reconciliation_import",
        land_journey_total: item.buckets.landJourneyTotal,
        flights_train_total: item.buckets.flightsTrainTotal,
        balance_due: item.balanceDue,
      },
    });
  }

  // Process explicitly confirmed Tab 2 items (BI, PO, INV)
  for (const item of needsConf) {
    if (skippedSet.has(item.uid)) continue;
    const targetKey = confirmedMappings[item.uid]?.targetTripKey;
    if (!targetKey) continue;
    const targetTripId =
      tripIdByKey.get(targetKey) ||
      (targetKey.startsWith("trip:") ? targetKey.slice(5) : null);
    if (!targetTripId) continue;

    if (item.sourceDocType === "BI" || item.sourceDocType === "PO") {
      const isBill = item.sourceDocType === "BI";
      const rawLine = (item.rawPayload?.line as { line_item_id?: string } | undefined)?.line_item_id || item.uid;
      const poNumber = typeof item.rawPayload?.poNumber === "string" ? item.rawPayload.poNumber : !isBill ? item.sourceDocNumber : null;

      // Check idempotently if this Zoho Bill/PO line item is already linked to this trip
      const dupFilter = isBill
        ? `zoho_bill_line_item_id=eq.${encodeURIComponent(rawLine)}`
        : `zoho_po_line_item_id=eq.${encodeURIComponent(rawLine)}`;
      const existingBkRes = await fetch(
        `${config.projectUrl}/rest/v1/workspace_trip_bookings?trip_id=eq.${encodeURIComponent(targetTripId)}&${dupFilter}&select=id&limit=1`,
        { method: "GET", headers, signal: AbortSignal.timeout(4000) }
      ).catch(() => null);
      const existingBk = existingBkRes?.ok ? ((await existingBkRes.json().catch(() => [])) as Array<{ id: string }>) : [];
      if (existingBk[0]?.id) {
        manuallyLinkedCount++;
        continue;
      }

      const bkRes = await fetch(`${config.projectUrl}/rest/v1/workspace_trip_bookings`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({
          trip_id: targetTripId,
          booking_type: "Stay",
          client_facing_title: item.lineDescription || "Curated Arrangement",
          internal_vendor_dmc: item.vendorOrContactName,
          booking_status: "Confirmed",
          contracted_net_cost: item.taxInclusiveAmount,
          inr_equivalent: item.taxInclusiveAmount,
          balance_payable_inr: item.taxInclusiveAmount,
          settlement_status: "Unpaid",
          zoho_po_id: !isBill ? item.sourceDocId : null,
          zoho_po_number: poNumber,
          zoho_po_line_item_id: !isBill ? rawLine : null,
          zoho_bill_id: isBill ? item.sourceDocId : null,
          zoho_bill_number: isBill ? item.sourceDocNumber : null,
          zoho_bill_line_item_id: isBill ? rawLine : null,
          allocation_scope: "line_item_split",
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);
      if (!bkRes || !bkRes.ok) {
        const errTxt = bkRes ? await bkRes.text().catch(() => "") : "Network error";
        dbErrors.push(`Booking save failed for ${item.sourceDocNumber}: ${errTxt || bkRes?.status}`);
        continue;
      }
      const bkRows = (await bkRes.json().catch(() => [])) as Array<{ id: string }>;
      if (bkRows[0]?.id) {
        await fetch(`${config.projectUrl}/rest/v1/workspace_vendor_payouts`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            booking_id: bkRows[0].id,
            trip_id: targetTripId,
            tranche_label: `${item.sourceDocNumber} — ${item.vendorOrContactName}`,
            amount_inr: item.taxInclusiveAmount,
            due_date: todayIso,
            payout_status: "Scheduled",
            zoho_po_id: !isBill ? item.sourceDocId : null,
            zoho_po_number: poNumber,
            zoho_bill_id: isBill ? item.sourceDocId : null,
            zoho_bill_number: isBill ? item.sourceDocNumber : null,
            zoho_bill_line_item_id: isBill ? rawLine : null,
            allocation_scope: "line_item_split",
          }),
          signal: AbortSignal.timeout(4000),
        }).catch(() => {});
        payablesInserted++;
      }
      await logTripEvent({
        projectUrl: config.projectUrl,
        secretKey: config.secretKey,
        tripId: targetTripId,
        eventType: "reconciliation_line_confirmed",
        actorId: caller.userId,
        actorName: caller.displayName || caller.email,
        comment: `Manually confirmed ${item.sourceDocType} ${item.sourceDocNumber} (${item.vendorOrContactName}, ₹${item.taxInclusiveAmount}).`,
      });
      manuallyLinkedCount++;
    } else if (item.sourceDocType === "INV") {
      await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(targetTripId)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          sync_source: "reconciliation_import",
          zoho_invoice_id: item.sourceDocId,
          zoho_invoice_number: item.sourceDocNumber,
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
      manuallyLinkedCount++;
    }
  }

  // Process Tab 4 Unpaired Zoho Docs (Link to Existing Deal or Create New CRM Deal)
  const unpairedDocs = Array.isArray(body.unpairedZohoDocs) ? body.unpairedZohoDocs : [];
  const createUnpairedSet = new Set(Array.isArray(body.createDealsForUnpaired) ? body.createDealsForUnpaired : []);
  for (const doc of unpairedDocs) {
    if (skippedSet.has(doc.uid)) continue;
    const mapping = confirmedMappings[doc.uid];
    if (mapping?.targetTripKey) {
      const targetTripId = mapping.targetTripKey.startsWith("trip:")
        ? mapping.targetTripKey.slice(5)
        : tripIdByKey.get(mapping.targetTripKey) || mapping.targetTripKey;
      if (!targetTripId) continue;

      const patchFields: Record<string, unknown> = {
        sync_source: "reconciliation_import",
        updated_at: new Date().toISOString(),
      };
      if (doc.sourceDocType === "SO") {
        patchFields.zoho_salesorder_id = doc.sourceDocId;
        patchFields.zoho_salesorder_number = doc.sourceDocNumber;
      } else {
        patchFields.zoho_invoice_id = doc.sourceDocId;
        patchFields.zoho_invoice_number = doc.sourceDocNumber;
      }
      const patchRes = await fetch(
        `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(targetTripId)}`,
        {
          method: "PATCH",
          headers,
          body: JSON.stringify(patchFields),
          signal: AbortSignal.timeout(4000),
        }
      ).catch(() => null);
      if (patchRes?.ok) {
        manuallyLinkedCount++;
        await logTripEvent({
          projectUrl: config.projectUrl,
          secretKey: config.secretKey,
          tripId: targetTripId,
          eventType: "reconciliation_line_confirmed",
          actorId: caller.userId,
          actorName: caller.displayName || caller.email,
          comment: `Linked unpaired Zoho ${doc.sourceDocType} ${doc.sourceDocNumber} (${doc.vendorOrContactName}, ₹${doc.taxInclusiveAmount}).`,
        });
      } else {
        const errTxt = patchRes ? await patchRes.text().catch(() => "") : "Network error";
        dbErrors.push(`Failed linking ${doc.sourceDocNumber}: ${errTxt || patchRes?.status}`);
      }
    } else if (createUnpairedSet.has(doc.uid)) {
      const custRes = await fetch(`${config.projectUrl}/rest/v1/workspace_customers`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({
          primary_name: doc.vendorOrContactName || "Zoho Client",
          zoho_synced: true,
          needs_contact_enrichment: true,
          metadata: { source: "reconciliation_import" },
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      const createdCust = custRes?.ok ? ((await custRes.json().catch(() => [])) as Array<{ id: string }>) : [];
      const customerId = createdCust[0]?.id;
      if (!customerId) continue;

      const insTrip = await fetch(`${config.projectUrl}/rest/v1/workspace_trips`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({
          customer_id: customerId,
          deal_channel: "DIRECT",
          lead_owner_id: caller.userId || null,
          destination: "Custom Curated Journey",
          travel_year: new Date().getFullYear(),
          travel_party_type: "Family",
          pax_adults: 2,
          pax_children: 0,
          deal_stage: "Booked/Won",
          payment_status: "In Progress",
          trip_status: "To Start",
          sync_source: "reconciliation_import",
          zoho_invoice_id: doc.sourceDocType === "INV" ? doc.sourceDocId : null,
          zoho_invoice_number: doc.sourceDocType === "INV" ? doc.sourceDocNumber : null,
          zoho_salesorder_id: doc.sourceDocType === "SO" ? doc.sourceDocId : null,
          zoho_salesorder_number: doc.sourceDocType === "SO" ? doc.sourceDocNumber : null,
          quote_price: doc.taxInclusiveAmount || 0,
          land_journey_total: doc.taxInclusiveAmount || 0,
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      if (insTrip?.ok) {
        const created = (await insTrip.json().catch(() => [])) as Array<{
          id: string;
          deal_reference_id: string;
        }>;
        if (created[0]?.id) {
          committedDeals.push({
            tripId: created[0].id,
            dealReferenceId: created[0].deal_reference_id || "",
            stage: "Booked/Won",
          });
          await logTripEvent({
            projectUrl: config.projectUrl,
            secretKey: config.secretKey,
            tripId: created[0].id,
            eventType: "reconciliation_imported",
            actorId: caller.userId,
            actorName: caller.displayName || caller.email,
            comment: `Created CRM deal from unpaired Zoho ${doc.sourceDocType} ${doc.sourceDocNumber} (₹${doc.taxInclusiveAmount}).`,
          });
        }
      }
    }
  }

  const ignoredUids = Array.isArray(body.ignoredUids) ? body.ignoredUids : [];

  if (
    dbErrors.length > 0 &&
    committedDeals.length === 0 &&
    manuallyLinkedCount === 0 &&
    payablesInserted === 0 &&
    ignoredUids.length === 0
  ) {
    return NextResponse.json(
      { ok: false, message: dbErrors[0] },
      { status: 500 }
    );
  }

  // Record committed audit run
  await fetch(`${config.projectUrl}/rest/v1/workspace_reconciliation_runs`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      run_by: caller.userId ?? null,
      status: "committed",
      summary_json: {
        committedDealsCount: committedDeals.length,
        manuallyLinkedCount,
        paymentsInserted,
        payablesInserted,
        skippedCount: skippedSet.size,
        ignoredUids,
      },
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});

  return NextResponse.json({
    ok: true,
    committedDeals,
    manuallyLinkedCount,
    paymentsInserted,
    payablesInserted,
    message: `Reconciled ${committedDeals.length} journey(s), ${manuallyLinkedCount} manual Zoho mapping(s), and ${payablesInserted} vendor payable(s).${dbErrors.length > 0 ? ` (${dbErrors.length} warning(s): ${dbErrors[0]})` : ""}`,
  });
}
