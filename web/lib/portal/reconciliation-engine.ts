import { fetchZohoDetail, fetchZohoList, getZohoConfig } from "@/lib/zoho/books-client";

export const EXCLUDED_VERIFICATION_EMAIL = "aanandhkumar@gmail.com";

export type MatchConfidence = "exact" | "fuzzy" | "none";
export type ReconciliationItemStatus = "AUTO_MATCHED" | "NEEDS_CONFIRMATION";

export interface HsnBucketBreakdown {
  landJourneyTotal: number;
  flightsTrainTotal: number;
  grossMarginAmount: number;
  gstAmount: number;
  totalQuoteAmount: number;
}

export interface ZohoLineItemInput {
  line_item_id?: string;
  item_id?: string;
  name?: string;
  description?: string;
  hsn_or_sac?: string;
  rate?: number;
  quantity?: number;
  item_total?: number;
  tax_percentage?: number;
  tax_name?: string;
  line_item_taxes?: Array<{ tax_name?: string; tax_percentage?: number; tax_amount?: number }>;
  customer_name?: string;
}

export interface ClientPaymentPreview {
  zohoPaymentId: string;
  amount: number;
  date: string;
  paymentMode: string;
  referenceNumber: string;
}

export interface VendorLinePreview {
  uid: string;
  sourceDocType: "BI" | "PO";
  sourceDocId: string;
  sourceDocNumber: string;
  lineItemId: string;
  vendorName: string;
  vendorGstin: string | null;
  description: string;
  quantity: number;
  rate: number;
  taxInclusiveAmount: number;
  dueDate: string | null;
  payableStatus: "open" | "overdue" | "partially_paid" | "paid";
  linkedPoId: string | null;
  linkedPoNumber: string | null;
  linkedPoLineItemId: string | null;
  allocationScope: "full_document" | "line_item_split";
  parsedClientName: string | null;
  matchStatus: ReconciliationItemStatus;
  conflictReason: string | null;
  suggestedTripKey: string | null;
}

export interface ReadyTripPreview {
  tripKey: string;
  sourceType: "website_lead" | "crm_trip";
  sourceLeadId: string | null;
  existingTripId: string | null;
  existingDealRef: string | null;
  existingCustomerId: string | null;
  customerCode: string | null;
  customerMatchConfidence: MatchConfidence;
  travellerName: string;
  mobileE164: string | null;
  email: string | null;
  destination: string;
  travelStartDate: string | null;
  travelEndDate: string | null;
  travelMonth: string | null;
  paxAdults: number;
  paxChildren: number;
  zohoEstimateId: string | null;
  zohoEstimateNumber: string | null;
  zohoSalesOrderId: string | null;
  zohoSalesOrderNumber: string | null;
  zohoInvoiceId: string | null;
  zohoInvoiceNumber: string | null;
  buckets: HsnBucketBreakdown;
  amountPaid: number;
  balanceDue: number;
  payments: ClientPaymentPreview[];
  vendorLines: VendorLinePreview[];
}

export interface ConfirmationGateItem {
  uid: string;
  category: "customer_match" | "client_zoho_chain" | "vendor_bill_po";
  sourceDocType: "SITE" | "QT" | "SO" | "INV" | "BI" | "PO";
  sourceDocId: string;
  sourceDocNumber: string;
  vendorOrContactName: string;
  lineDescription: string;
  quantity: number;
  rate: number;
  taxInclusiveAmount: number;
  conflictReason: string;
  suggestedTargetKey: string | null;
  rawPayload: Record<string, unknown>;
}

export interface ReconciliationPreviewResponse {
  ok: boolean;
  dryRunZoho: boolean;
  excludedVerificationTrips: Array<{
    sourceId: string;
    travellerName: string;
    email: string;
    destination: string;
    reason: string;
  }>;
  kpis: {
    confirmedSiteTripsFound: number;
    autoMatchedCount: number;
    needsConfirmationCount: number;
    openReceivablesInr: number;
    openVendorPayablesInr: number;
  };
  readyToSync: ReadyTripPreview[];
  needsConfirmation: ConfirmationGateItem[];
  siteTripsWithoutZoho: ReadyTripPreview[];
  unpairedZohoDocs: ConfirmationGateItem[];
  availableTargetDeals: Array<{
    key: string;
    label: string;
  }>;
}

export function isVerificationAccountEmail(email?: string | null): boolean {
  return (email || "").trim().toLowerCase() === EXCLUDED_VERIFICATION_EMAIL;
}

export function normalizeName(name?: string | null): string {
  return (name || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeLast10(phone?: string | null): string {
  const digits = (phone || "").replace(/\D/g, "");
  return digits.length >= 7 ? digits.slice(-10) : "";
}

function isFuzzyNameMatch(a?: string | null, b?: string | null): boolean {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  const tokensA = new Set(na.split(" ").filter((t) => t.length >= 3));
  const tokensB = nb.split(" ").filter((t) => t.length >= 3);
  const overlap = tokensB.filter((t) => tokensA.has(t));
  return overlap.length >= 1 && overlap.length >= Math.min(tokensA.size, tokensB.length);
}

/**
 * Parses Zoho HSN 998555 line items into RAAHI-02 Two-Bucket client totals
 * and internal 5% margin GST totals (CRM-17-11).
 */
export function parseHsn998555Buckets(lineItems: ZohoLineItemInput[]): HsnBucketBreakdown {
  let landJourneyTotal = 0;
  let flightsTrainTotal = 0;
  let grossMarginAmount = 0;
  let gstAmount = 0;

  const flightKeywordRx = /\b(flight|flights|airfare|airline|air\s*ticket|rail|train|irctc|indigo|air\s*india|vistara|akasa)\b/i;
  const marginKeywordRx = /\b(service\s*charge|service\s*charges|logistics|facilitation|commission|margin)\b/i;

  for (const li of lineItems || []) {
    const label = `${li.name || ""} ${li.description || ""}`.trim();
    const baseTotal = Number(li.item_total ?? Number(li.rate ?? 0) * Number(li.quantity ?? 1));
    const taxes = Array.isArray(li.line_item_taxes) ? li.line_item_taxes : [];
    const taxSum = taxes.reduce((s, t) => s + Number(t.tax_amount ?? 0), 0);
    const taxPct =
      Number(li.tax_percentage ?? 0) ||
      taxes.reduce((s, t) => s + Number(t.tax_percentage ?? 0), 0);

    const lineGrossWithTax = baseTotal + taxSum;

    if (flightKeywordRx.test(label)) {
      flightsTrainTotal += lineGrossWithTax;
      continue;
    }

    const isFivePercentMargin =
      marginKeywordRx.test(label) || Math.abs(taxPct - 5) < 0.25;

    if (isFivePercentMargin) {
      // Support both exclusive tax (base + 5%) and tax-inclusive 5% calculation
      const computedTax =
        taxSum > 0 ? taxSum : Math.round((baseTotal - baseTotal / 1.05) * 100) / 100;
      const computedPreTax =
        taxSum > 0 ? baseTotal : Math.round((baseTotal - computedTax) * 100) / 100;
      grossMarginAmount += computedPreTax;
      gstAmount += computedTax;
      landJourneyTotal += taxSum > 0 ? lineGrossWithTax : baseTotal;
    } else {
      landJourneyTotal += lineGrossWithTax;
    }
  }

  landJourneyTotal = Math.round(landJourneyTotal * 100) / 100;
  flightsTrainTotal = Math.round(flightsTrainTotal * 100) / 100;
  grossMarginAmount = Math.round(grossMarginAmount * 100) / 100;
  gstAmount = Math.round(gstAmount * 100) / 100;

  return {
    landJourneyTotal,
    flightsTrainTotal,
    grossMarginAmount,
    gstAmount,
    totalQuoteAmount: Math.round((landJourneyTotal + flightsTrainTotal) * 100) / 100,
  };
}

export interface ExistingCrmCustomer {
  id: string;
  customer_code: string;
  auth_user_id?: string | null;
  primary_name: string;
  primary_mobile?: string | null;
  secondary_mobile?: string | null;
  primary_email?: string | null;
}

export function resolveCustomerMatch(
  candidate: {
    authUserId?: string | null;
    mobileE164?: string | null;
    email?: string | null;
    name?: string | null;
  },
  customers: ExistingCrmCustomer[]
): { customer: ExistingCrmCustomer | null; confidence: MatchConfidence } {
  if (candidate.authUserId) {
    const byAuth = customers.find((c) => c.auth_user_id === candidate.authUserId);
    if (byAuth) return { customer: byAuth, confidence: "exact" };
  }
  const candDigits = normalizeLast10(candidate.mobileE164);
  if (candDigits) {
    const byMobile = customers.find(
      (c) =>
        normalizeLast10(c.primary_mobile) === candDigits ||
        normalizeLast10(c.secondary_mobile) === candDigits
    );
    if (byMobile) return { customer: byMobile, confidence: "exact" };
  }
  const candEmail = (candidate.email || "").trim().toLowerCase();
  if (candEmail) {
    const byEmail = customers.find(
      (c) => (c.primary_email || "").trim().toLowerCase() === candEmail
    );
    if (byEmail) return { customer: byEmail, confidence: "exact" };
  }
  const candName = normalizeName(candidate.name);
  if (candName) {
    const exactName = customers.find((c) => normalizeName(c.primary_name) === candName);
    if (exactName) return { customer: exactName, confidence: "fuzzy" };
    const fuzzy = customers.find((c) => isFuzzyNameMatch(c.primary_name, candidate.name));
    if (fuzzy) return { customer: fuzzy, confidence: "fuzzy" };
  }
  return { customer: null, confidence: "none" };
}

function extractClientNameFromBillLine(line: ZohoLineItemInput, billNotes?: string): string | null {
  if (line.customer_name && line.customer_name.trim()) return line.customer_name.trim();
  const text = `${line.name || ""} ${line.description || ""} ${billNotes || ""}`;
  const m = text.match(/(?:Client|Guest|Traveller|Pax)\s*[:\-]\s*([A-Za-z][A-Za-z\s.]{2,40})/i);
  if (m?.[1]) return m[1].trim();
  return null;
}

export async function runReconciliationPreview(params: {
  projectUrl: string;
  secretKey: string;
  adminUserId?: string | null;
}): Promise<ReconciliationPreviewResponse> {
  const headers = {
    apikey: params.secretKey,
    Authorization: `Bearer ${params.secretKey}`,
    "Content-Type": "application/json",
  };

  // Phase A: Load Website Leads, Active Unlinked CRM Trips, All Active Target Trips, Completed Trips, Customers, Accounts & Existing Reconciled Links
  const [leadsRes, tripsRes, allActiveRes, completedRes, custRes, acctRes, linkedBkRes, linkedTripsRes, runsRes] = await Promise.all([
    fetch(
      `${params.projectUrl}/rest/v1/journey_passport_leads?crm_deal_id=is.null&select=*&order=created_at.desc&limit=500`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/workspace_trips?deal_stage=in.(Booked/Won,In%20Travel)&zoho_salesorder_id=is.null&zoho_invoice_id=is.null&sync_source=neq.reconciliation_import&select=*,workspace_customers(*)&order=created_at.desc&limit=300`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/workspace_trips?deal_stage=in.(Booked/Won,In%20Travel,Proposal%20Sent,In%20Progress,Enquiry)&trip_status=neq.Complete&select=id,deal_reference_id,destination,start_date,travel_month,deal_stage,workspace_customers(primary_name,primary_email)&order=created_at.desc&limit=500`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/workspace_trips?or=(deal_stage.in.(Complete,Lost,Cancelled),trip_status.eq.Complete)&select=deal_reference_id,workspace_customers(primary_name)&limit=1000`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/workspace_customers?select=id,customer_code,auth_user_id,primary_name,primary_mobile,secondary_mobile,primary_email&limit=2000`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/customer_accounts?select=id,full_name,email,mobile_e164`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/workspace_trip_bookings?or=(zoho_bill_line_item_id.not.is.null,zoho_po_line_item_id.not.is.null,zoho_bill_id.not.is.null,zoho_po_id.not.is.null)&select=zoho_bill_id,zoho_bill_line_item_id,zoho_po_id,zoho_po_line_item_id&limit=2000`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/workspace_trips?or=(zoho_invoice_id.not.is.null,zoho_salesorder_id.not.is.null)&select=zoho_invoice_id,zoho_salesorder_id&limit=2000`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/workspace_reconciliation_runs?status=eq.committed&select=summary_json&order=created_at.desc&limit=50`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
  ]);

  const rawLeads = leadsRes.ok ? ((await leadsRes.json()) as Array<Record<string, unknown>>) : [];
  const rawCrmTrips = tripsRes.ok ? ((await tripsRes.json()) as Array<Record<string, unknown>>) : [];
  const allActiveTrips = allActiveRes.ok ? ((await allActiveRes.json()) as Array<Record<string, unknown>>) : [];
  const completedTrips = completedRes.ok ? ((await completedRes.json()) as Array<Record<string, unknown>>) : [];
  const customers = custRes.ok ? ((await custRes.json()) as ExistingCrmCustomer[]) : [];
  const accounts = acctRes.ok ? ((await acctRes.json()) as Array<{ id: string; full_name: string; email: string; mobile_e164?: string | null }>) : [];
  const existingLinkedBookings = linkedBkRes.ok ? ((await linkedBkRes.json()) as Array<Record<string, unknown>>) : [];
  const existingLinkedTrips = linkedTripsRes.ok ? ((await linkedTripsRes.json()) as Array<Record<string, unknown>>) : [];
  const pastCommittedRuns = runsRes.ok ? ((await runsRes.json()) as Array<{ summary_json?: { ignoredUids?: string[] } }>) : [];

  const alreadyLinkedBillLineIds = new Set<string>();
  const alreadyLinkedPoIds = new Set<string>();
  const alreadyLinkedPoLineIds = new Set<string>();
  for (const bk of existingLinkedBookings) {
    if (typeof bk.zoho_bill_line_item_id === "string" && bk.zoho_bill_line_item_id) {
      alreadyLinkedBillLineIds.add(bk.zoho_bill_line_item_id);
    }
    if (typeof bk.zoho_po_id === "string" && bk.zoho_po_id) {
      alreadyLinkedPoIds.add(bk.zoho_po_id);
    }
    if (typeof bk.zoho_po_line_item_id === "string" && bk.zoho_po_line_item_id) {
      alreadyLinkedPoLineIds.add(bk.zoho_po_line_item_id);
    }
  }

  const alreadyLinkedInvoiceIds = new Set<string>();
  const alreadyLinkedSalesOrderIds = new Set<string>();
  for (const lt of existingLinkedTrips) {
    if (typeof lt.zoho_invoice_id === "string" && lt.zoho_invoice_id) {
      alreadyLinkedInvoiceIds.add(lt.zoho_invoice_id);
    }
    if (typeof lt.zoho_salesorder_id === "string" && lt.zoho_salesorder_id) {
      alreadyLinkedSalesOrderIds.add(lt.zoho_salesorder_id);
    }
  }

  const persistedIgnoredUids = new Set<string>();
  for (const run of pastCommittedRuns) {
    const ignored = run.summary_json?.ignoredUids;
    if (Array.isArray(ignored)) {
      for (const uid of ignored) {
        if (typeof uid === "string" && uid) persistedIgnoredUids.add(uid);
      }
    }
  }

  const completedDealRefs = new Set<string>();
  const completedClientNames = new Set<string>();
  for (const ct of completedTrips) {
    if (typeof ct.deal_reference_id === "string" && ct.deal_reference_id) {
      completedDealRefs.add(ct.deal_reference_id.trim());
    }
    const cc = ct.workspace_customers as { primary_name?: string } | null;
    if (cc?.primary_name) completedClientNames.add(normalizeName(cc.primary_name));
  }

  const activeClientNames = new Set<string>();
  const availableTargetDealsMap = new Map<string, { key: string; label: string }>();
  for (const at of allActiveTrips) {
    const ac = at.workspace_customers as { primary_name?: string; primary_email?: string | null } | null;
    if (isVerificationAccountEmail(ac?.primary_email)) continue;
    const name = ac?.primary_name || "Traveller";
    activeClientNames.add(normalizeName(name));
    const key = `trip:${String(at.id)}`;
    availableTargetDealsMap.set(key, {
      key,
      label: `${String(at.deal_reference_id || "DDSMV")} — ${name} — ${String(at.destination || "")} (${String(at.start_date || at.travel_month || "TBD")})`,
    });
  }

  const acctByMobile = new Map<string, (typeof accounts)[0]>();
  for (const a of accounts) {
    const d = normalizeLast10(a.mobile_e164);
    if (d) acctByMobile.set(d, a);
  }

  const excludedVerificationTrips: ReconciliationPreviewResponse["excludedVerificationTrips"] = [];
  const activeAnchors: ReadyTripPreview[] = [];
  const needsConfirmation: ConfirmationGateItem[] = [];

  // Anchor confirmed/booked website leads (or active un-synced CRM trips)
  for (const lead of rawLeads) {
    const statusLower = String(lead.status || "").toLowerCase();
    if (!["confirmed", "booked", "won"].includes(statusLower)) continue;

    const mob = typeof lead.mobile_e164 === "string" ? lead.mobile_e164 : null;
    const matchedAcct = mob ? acctByMobile.get(normalizeLast10(mob)) : undefined;
    const email = (typeof lead.email === "string" ? lead.email : matchedAcct?.email) || null;
    const name = String(lead.guest_name || matchedAcct?.full_name || "Website Traveller");

    if (isVerificationAccountEmail(email)) {
      excludedVerificationTrips.push({
        sourceId: String(lead.id),
        travellerName: name,
        email: EXCLUDED_VERIFICATION_EMAIL,
        destination: String(lead.destination_summary || "Website Journey"),
        reason: "Verification Account Excluded (aanandhkumar@gmail.com)",
      });
      continue;
    }

    const match = resolveCustomerMatch(
      { authUserId: matchedAcct?.id, mobileE164: mob, email, name },
      customers
    );

    const destArr = Array.isArray(lead.preferred_destinations)
      ? (lead.preferred_destinations as Array<{ canonicalName?: string }>)
          .map((d) => d.canonicalName)
          .filter(Boolean)
          .join(", ")
      : "";

    const tripKey = `lead:${String(lead.id)}`;
    activeAnchors.push({
      tripKey,
      sourceType: "website_lead",
      sourceLeadId: String(lead.id),
      existingTripId: null,
      existingDealRef: null,
      existingCustomerId: match.customer?.id ?? null,
      customerCode: match.customer?.customer_code ?? null,
      customerMatchConfidence: match.confidence,
      travellerName: name,
      mobileE164: mob,
      email,
      destination: destArr || String(lead.getaway_description || "Curated Journey"),
      travelStartDate: typeof lead.start_date === "string" ? lead.start_date : null,
      travelEndDate: typeof lead.end_date === "string" ? lead.end_date : null,
      travelMonth: typeof lead.timing === "string" ? lead.timing : null,
      paxAdults: 2,
      paxChildren: 0,
      zohoEstimateId: null,
      zohoEstimateNumber: null,
      zohoSalesOrderId: null,
      zohoSalesOrderNumber: null,
      zohoInvoiceId: null,
      zohoInvoiceNumber: null,
      buckets: {
        landJourneyTotal: 0,
        flightsTrainTotal: 0,
        grossMarginAmount: 0,
        gstAmount: 0,
        totalQuoteAmount: 0,
      },
      amountPaid: 0,
      balanceDue: 0,
      payments: [],
      vendorLines: [],
    });
  }

  for (const t of rawCrmTrips) {
    const cust = t.workspace_customers as ExistingCrmCustomer | null;
    if (isVerificationAccountEmail(cust?.primary_email)) {
      excludedVerificationTrips.push({
        sourceId: String(t.id),
        travellerName: cust?.primary_name || "Verification Account",
        email: EXCLUDED_VERIFICATION_EMAIL,
        destination: String(t.destination || ""),
        reason: "Verification Account Excluded (aanandhkumar@gmail.com)",
      });
      continue;
    }

    const tripKey = `trip:${String(t.id)}`;
    activeAnchors.push({
      tripKey,
      sourceType: "crm_trip",
      sourceLeadId: null,
      existingTripId: String(t.id),
      existingDealRef: String(t.deal_reference_id || ""),
      existingCustomerId: cust?.id ?? null,
      customerCode: cust?.customer_code ?? null,
      customerMatchConfidence: "exact",
      travellerName: cust?.primary_name || "Traveller",
      mobileE164: cust?.primary_mobile ?? null,
      email: cust?.primary_email ?? null,
      destination: String(t.destination || ""),
      travelStartDate: typeof t.start_date === "string" ? t.start_date : null,
      travelEndDate: typeof t.end_date === "string" ? t.end_date : null,
      travelMonth: typeof t.travel_month === "string" ? t.travel_month : null,
      paxAdults: Number(t.pax_adults ?? 2),
      paxChildren: Number(t.pax_children ?? 0),
      zohoEstimateId: typeof t.zoho_estimate_id === "string" ? t.zoho_estimate_id : null,
      zohoEstimateNumber: typeof t.zoho_estimate_number === "string" ? t.zoho_estimate_number : null,
      zohoSalesOrderId: null,
      zohoSalesOrderNumber: null,
      zohoInvoiceId: null,
      zohoInvoiceNumber: null,
      buckets: {
        landJourneyTotal: Number(t.quote_price ?? 0),
        flightsTrainTotal: 0,
        grossMarginAmount: Number(t.profit ?? 0),
        gstAmount: Number(t.gst_amount ?? 0),
        totalQuoteAmount: Number(t.quote_price ?? 0),
      },
      amountPaid: Number(t.amount_received ?? 0),
      balanceDue: Number(t.balance_due ?? 0),
      payments: [],
      vendorLines: [],
    });
  }

  // Phase B & C: Fetch Zoho Books Client & Vendor Documents
  const zohoCfg = getZohoConfig();
  const dryRunZoho = !zohoCfg.configured;
  const unpairedZohoDocs: ConfirmationGateItem[] = [];

  if (zohoCfg.configured) {
    const [estRes, soRes, invRes, payRes, billRes, poRes] = await Promise.all([
      fetchZohoList<Record<string, unknown>>("/estimates", "estimates"),
      fetchZohoList<Record<string, unknown>>("/salesorders", "salesorders"),
      fetchZohoList<Record<string, unknown>>("/invoices", "invoices"),
      fetchZohoList<Record<string, unknown>>("/customerpayments", "customerpayments"),
      fetchZohoList<Record<string, unknown>>("/bills", "bills"),
      fetchZohoList<Record<string, unknown>>("/purchaseorders", "purchaseorders"),
    ]);

    const cutoff45Iso = new Date(Date.now() - 45 * 86_400_000).toISOString().slice(0, 10);
    const cutoff30Iso = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);

    const estimates = estRes.items;
    const salesOrders = soRes.items;
    const invoices = invRes.items.filter((inv) => {
      const st = String(inv.status || "").toLowerCase();
      if (!["draft", "sent", "overdue", "partially_paid", "paid"].includes(st)) return false;
      const refNum = String(inv.reference_number || "").trim();
      const custNorm = normalizeName(String(inv.customer_name || ""));
      if (refNum && completedDealRefs.has(refNum)) return false;
      if (st === "paid") {
        // Include paid invoices only if recent (<= 45d) or tied to an active client (not completed-only)
        const invDate = String(inv.date || "");
        const isCompletedOnly = completedClientNames.has(custNorm) && !activeClientNames.has(custNorm);
        if (isCompletedOnly) return false;
        if (invDate && invDate < cutoff45Iso && !activeClientNames.has(custNorm)) return false;
      }
      return true;
    });
    const payments = payRes.items;
    const bills = billRes.items.filter((b) => {
      const st = String(b.status || "").toLowerCase();
      if (["open", "overdue", "partially_paid"].includes(st)) return true;
      if (st === "paid") {
        // Only include paid bills within the active 30-day window (skip historical completed trip bills)
        const billDate = String(b.date || "");
        return Boolean(billDate && billDate >= cutoff30Iso);
      }
      return false;
    });
    const purchaseOrders = poRes.items;

    // Count active trips per normalized customer name for multi-trip conflict check
    const tripCountByName = new Map<string, number>();
    for (const anchor of activeAnchors) {
      const k = normalizeName(anchor.travellerName);
      tripCountByName.set(k, (tripCountByName.get(k) || 0) + 1);
    }

    // Match Invoices & Sales Orders to activeAnchors
    const matchedAnchorKeys = new Set<string>();
    for (const inv of invoices) {
      const invId = String(inv.invoice_id || "");
      if (alreadyLinkedInvoiceIds.has(invId) || persistedIgnoredUids.has(`inv:${invId}`)) {
        continue;
      }
      const invNum = String(inv.invoice_number || "");
      const refNum = String(inv.reference_number || "").trim();
      const contactName = String(inv.customer_name || "");

      let target: ReadyTripPreview | undefined;
      let fuzzyOrAmbiguousReason: string | null = null;

      if (refNum) {
        target = activeAnchors.find(
          (a) => a.existingDealRef === refNum || a.sourceLeadId === refNum
        );
      }
      if (!target && contactName) {
        const matches = activeAnchors.filter(
          (a) => normalizeName(a.travellerName) === normalizeName(contactName)
        );
        if (matches.length === 1) {
          target = matches[0];
        } else if (matches.length > 1) {
          fuzzyOrAmbiguousReason = "Multiple active trips for client";
        } else {
          const fuzzy = activeAnchors.filter((a) => isFuzzyNameMatch(a.travellerName, contactName));
          if (fuzzy.length > 0) {
            fuzzyOrAmbiguousReason = "Fuzzy name match";
          }
        }
      }

      const detail = await fetchZohoDetail<Record<string, unknown>>(`/invoices/${invId}`, "invoice");
      const lineItems = (detail?.line_items as ZohoLineItemInput[]) || [];
      const buckets = parseHsn998555Buckets(lineItems);

      if (!target || fuzzyOrAmbiguousReason) {
        const item: ConfirmationGateItem = {
          uid: `inv:${invId}`,
          category: "client_zoho_chain",
          sourceDocType: "INV",
          sourceDocId: invId,
          sourceDocNumber: invNum,
          vendorOrContactName: contactName || "Unknown Contact",
          lineDescription: lineItems.map((l) => l.name || l.description).filter(Boolean).join("; ") || invNum,
          quantity: 1,
          rate: buckets.totalQuoteAmount || Number(inv.total ?? 0),
          taxInclusiveAmount: buckets.totalQuoteAmount || Number(inv.total ?? 0),
          conflictReason: fuzzyOrAmbiguousReason || "Unpaired Zoho Invoice (no matching active site trip)",
          suggestedTargetKey: null,
          rawPayload: inv,
        };
        if (fuzzyOrAmbiguousReason) {
          needsConfirmation.push(item);
        } else {
          unpairedZohoDocs.push(item);
        }
        continue;
      }

      matchedAnchorKeys.add(target.tripKey);
      target.zohoInvoiceId = invId;
      target.zohoInvoiceNumber = invNum;
      if (buckets.totalQuoteAmount > 0) {
        target.buckets = buckets;
      }

      // Link matching Sales Order & Estimate
      const linkedSo = salesOrders.find(
        (s) =>
          (refNum && String(s.reference_number || "") === refNum) ||
          normalizeName(String(s.customer_name || "")) === normalizeName(target!.travellerName)
      );
      if (linkedSo) {
        target.zohoSalesOrderId = String(linkedSo.salesorder_id || "");
        target.zohoSalesOrderNumber = String(linkedSo.salesorder_number || "");
      }
      const linkedEst = estimates.find(
        (e) =>
          (refNum && String(e.reference_number || "") === refNum) ||
          normalizeName(String(e.customer_name || "")) === normalizeName(target!.travellerName)
      );
      if (linkedEst) {
        target.zohoEstimateId = String(linkedEst.estimate_id || "");
        target.zohoEstimateNumber = String(linkedEst.estimate_number || "");
      }

      // Link Customer Payments
      const invPayments = payments.filter(
        (p) =>
          String(p.customer_id || "") === String(inv.customer_id || "") &&
          Number(p.amount ?? 0) > 0
      );
      target.payments = invPayments.map((p) => ({
        zohoPaymentId: String(p.payment_id || ""),
        amount: Number(p.amount ?? 0),
        date: String(p.date || new Date().toISOString().slice(0, 10)),
        paymentMode: String(p.payment_mode || "Bank Transfer"),
        referenceNumber: String(p.reference_number || ""),
      }));
      const totalAmt = target.buckets.totalQuoteAmount || Number(inv.total ?? 0);
      const bal = Number(inv.balance ?? 0);
      target.amountPaid = Math.max(0, totalAmt - bal);
      target.balanceDue = Math.max(0, bal);
    }

    // Phase C: Bill-First Reverse Resolution (BI-XXXXX -> PO-XXXXX)
    const billedPoIds = new Set<string>();
    for (const bill of bills) {
      const billId = String(bill.bill_id || "");
      const billNum = String(bill.bill_number || "");
      const vendorName = String(bill.vendor_name || "Vendor");
      const billStatus = String(bill.status || "open").toLowerCase() as VendorLinePreview["payableStatus"];
      const dueDate = typeof bill.due_date === "string" ? bill.due_date : null;

      const billDetail = await fetchZohoDetail<Record<string, unknown>>(`/bills/${billId}`, "bill");
      const billLines = (billDetail?.line_items as ZohoLineItemInput[]) || [];
      const linkedPoId =
        Array.isArray(billDetail?.purchaseorders) && billDetail.purchaseorders[0]
          ? String((billDetail.purchaseorders[0] as { purchaseorder_id?: string }).purchaseorder_id || "")
          : null;
      if (linkedPoId) billedPoIds.add(linkedPoId);

      const matchedPo = linkedPoId
        ? purchaseOrders.find((p) => String(p.purchaseorder_id || "") === linkedPoId)
        : purchaseOrders.find((p) => {
            const pNum = String(p.purchaseorder_number || "").replace(/^PO-/i, "");
            return pNum && billNum.replace(/^BI-/i, "").startsWith(pNum);
          });
      const poNumber = matchedPo ? String(matchedPo.purchaseorder_number || "") : null;

      for (let idx = 0; idx < billLines.length; idx++) {
        const bl = billLines[idx];
        const lineId = String(bl.line_item_id || `${billId}-L${idx + 1}`);
        const billUid = `bi:${billId}:${lineId}`;
        if (
          alreadyLinkedBillLineIds.has(lineId) ||
          alreadyLinkedBillLineIds.has(billUid) ||
          persistedIgnoredUids.has(billUid)
        ) {
          continue;
        }
        const amt = Number(bl.item_total ?? Number(bl.rate ?? 0) * Number(bl.quantity ?? 1));
        const parsedClient = extractClientNameFromBillLine(bl, String(billDetail?.notes || ""));

        if (!parsedClient) {
          needsConfirmation.push({
            uid: `bi:${billId}:${lineId}`,
            category: "vendor_bill_po",
            sourceDocType: "BI",
            sourceDocId: billId,
            sourceDocNumber: billNum,
            vendorOrContactName: vendorName,
            lineDescription: `${bl.name || bl.description || "Vendor Bill Line"}`,
            quantity: Number(bl.quantity ?? 1),
            rate: Number(bl.rate ?? amt),
            taxInclusiveAmount: amt,
            conflictReason: "Unnamed BI- entry (no client name on Bill line)",
            suggestedTargetKey: null,
            rawPayload: { bill, line: bl, poNumber },
          });
          continue;
        }

        const normClient = normalizeName(parsedClient);
        // Skip Bill lines belonging solely to already-completed historical trips
        if (completedClientNames.has(normClient) && !activeClientNames.has(normClient)) {
          continue;
        }
        const exactTrips = activeAnchors.filter((a) => normalizeName(a.travellerName) === normClient);
        if (exactTrips.length === 1) {
          const trip = exactTrips[0];
          trip.vendorLines.push({
            uid: `bi:${billId}:${lineId}`,
            sourceDocType: "BI",
            sourceDocId: billId,
            sourceDocNumber: billNum,
            lineItemId: lineId,
            vendorName,
            vendorGstin: typeof billDetail?.gst_no === "string" ? billDetail.gst_no : null,
            description: String(bl.name || bl.description || "Vendor Arrangement"),
            quantity: Number(bl.quantity ?? 1),
            rate: Number(bl.rate ?? amt),
            taxInclusiveAmount: amt,
            dueDate,
            payableStatus: billStatus,
            linkedPoId: matchedPo ? String(matchedPo.purchaseorder_id || "") : linkedPoId,
            linkedPoNumber: poNumber,
            linkedPoLineItemId: null,
            allocationScope: billLines.length > 1 ? "line_item_split" : "full_document",
            parsedClientName: parsedClient,
            matchStatus: "AUTO_MATCHED",
            conflictReason: null,
            suggestedTripKey: trip.tripKey,
          });
        } else {
          needsConfirmation.push({
            uid: `bi:${billId}:${lineId}`,
            category: "vendor_bill_po",
            sourceDocType: "BI",
            sourceDocId: billId,
            sourceDocNumber: billNum,
            vendorOrContactName: vendorName,
            lineDescription: `${bl.name || bl.description || "Vendor Bill Line"} (Client: ${parsedClient})`,
            quantity: Number(bl.quantity ?? 1),
            rate: Number(bl.rate ?? amt),
            taxInclusiveAmount: amt,
            conflictReason:
              exactTrips.length > 1
                ? "Multiple active trips for client"
                : "Fuzzy or unmatched client name on Bill line",
            suggestedTargetKey: exactTrips[0]?.tripKey ?? null,
            rawPayload: { bill, line: bl, poNumber },
          });
        }
      }
    }

    // Open unbilled POs ALWAYS require human confirmation (POs don't carry client names)
    for (const po of purchaseOrders) {
      const poId = String(po.purchaseorder_id || "");
      const poUid = `po:${poId}`;
      if (
        billedPoIds.has(poId) ||
        alreadyLinkedPoIds.has(poId) ||
        alreadyLinkedPoLineIds.has(poUid) ||
        persistedIgnoredUids.has(poUid)
      ) {
        continue;
      }
      const poStatus = String(po.status || "").toLowerCase();
      if (!["open", "issued"].includes(poStatus)) continue;
      needsConfirmation.push({
        uid: `po:${poId}`,
        category: "vendor_bill_po",
        sourceDocType: "PO",
        sourceDocId: poId,
        sourceDocNumber: String(po.purchaseorder_number || ""),
        vendorOrContactName: String(po.vendor_name || "Vendor"),
        lineDescription: `Unbilled Purchase Order (${String(po.purchaseorder_number || "")})`,
        quantity: 1,
        rate: Number(po.total ?? 0),
        taxInclusiveAmount: Number(po.total ?? 0),
        conflictReason: "Unbilled PO — no client name in Zoho",
        suggestedTargetKey: null,
        rawPayload: po,
      });
    }
  }

  const readyToSync: ReadyTripPreview[] = [];
  const siteTripsWithoutZoho: ReadyTripPreview[] = [];

  for (const anchor of activeAnchors) {
    if (anchor.customerMatchConfidence === "fuzzy") {
      needsConfirmation.push({
        uid: `cust:${anchor.tripKey}`,
        category: "customer_match",
        sourceDocType: "SITE",
        sourceDocId: anchor.sourceLeadId || anchor.existingTripId || anchor.tripKey,
        sourceDocNumber: anchor.existingDealRef || "SITE-TRIP",
        vendorOrContactName: anchor.travellerName,
        lineDescription: `${anchor.destination} (${anchor.travelStartDate || anchor.travelMonth || "Dates TBD"})`,
        quantity: 1,
        rate: anchor.buckets.totalQuoteAmount,
        taxInclusiveAmount: anchor.buckets.totalQuoteAmount,
        conflictReason: "Fuzzy name match against workspace_customers",
        suggestedTargetKey: anchor.tripKey,
        rawPayload: { anchor },
      });
    } else if (
      anchor.zohoInvoiceId ||
      anchor.zohoSalesOrderId ||
      anchor.zohoEstimateId ||
      anchor.vendorLines.length > 0 ||
      anchor.payments.length > 0
    ) {
      readyToSync.push(anchor);
    } else if (anchor.sourceType === "website_lead") {
      siteTripsWithoutZoho.push(anchor);
    }
  }

  const openReceivablesInr = readyToSync.reduce((s, r) => s + r.balanceDue, 0);
  const openVendorPayablesInr = readyToSync.reduce(
    (s, r) =>
      s +
      r.vendorLines
        .filter((v) => v.payableStatus !== "paid")
        .reduce((vs, v) => vs + v.taxInclusiveAmount, 0),
    0
  );

  // Record preview audit run
  await fetch(`${params.projectUrl}/rest/v1/workspace_reconciliation_runs`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      run_by: params.adminUserId ?? null,
      status: "preview",
      summary_json: {
        confirmedSiteTripsFound: activeAnchors.filter((a) => a.sourceType === "website_lead").length,
        autoMatchedCount: readyToSync.length,
        needsConfirmationCount: needsConfirmation.length,
        excludedVerificationCount: excludedVerificationTrips.length,
      },
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});

  for (const a of activeAnchors) {
    if (!availableTargetDealsMap.has(a.tripKey)) {
      availableTargetDealsMap.set(a.tripKey, {
        key: a.tripKey,
        label: `${a.existingDealRef || "NEW-DDSMV"} — ${a.travellerName} — ${a.destination} (${a.travelStartDate || a.travelMonth || "TBD"})`,
      });
    }
  }

  return {
    ok: true,
    dryRunZoho,
    excludedVerificationTrips,
    kpis: {
      confirmedSiteTripsFound: activeAnchors.length,
      autoMatchedCount: readyToSync.length,
      needsConfirmationCount: needsConfirmation.length,
      openReceivablesInr,
      openVendorPayablesInr,
    },
    readyToSync,
    needsConfirmation,
    siteTripsWithoutZoho,
    unpairedZohoDocs,
    availableTargetDeals: Array.from(availableTargetDealsMap.values()),
  };
}
