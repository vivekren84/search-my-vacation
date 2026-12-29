import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { checkDeskUserTripOwnership, getAdminHeaders, hasProhibitedBrandTerm, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { renderOfficialLetterheadHtml, type LetterheadTemplateType } from "@/lib/portal/letterhead-templates";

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
    templateType?: LetterheadTemplateType;
    action?: "preview" | "send_email" | "log_whatsapp" | "log_pdf";
    customNotes?: string;
    indicativeFlightsBand?: string;
  };

  const templateType = body.templateType || "quotation";
  const action = body.action || "preview";
  if (body.customNotes && hasProhibitedBrandTerm(body.customNotes)) {
    return NextResponse.json(
      { ok: false, message: "Brand Tone Mandate violation: prohibited term detected in notes." },
      { status: 400 }
    );
  }

  const headers = getAdminHeaders(config.secretKey);
  const [tripRes, payRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(id)}&select=*,workspace_customers(primary_name,primary_mobile,primary_email,is_archived)&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trip_payments?trip_id=eq.${encodeURIComponent(id)}&order=payment_date.desc&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    ),
  ]);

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

  const cust = trip.workspace_customers as {
    primary_name?: string;
    primary_mobile?: string | null;
    primary_email?: string | null;
    is_archived?: boolean | null;
  } | null;
  const pays = payRes.ok ? ((await payRes.json()) as Array<Record<string, unknown>>) : [];
  const latestPay = pays[0];

  const travelWindow = trip.start_date
    ? `${String(trip.start_date)}${trip.end_date ? ` to ${String(trip.end_date)}` : ""}`
    : `${String(trip.travel_month || "Flexible")} ${String(trip.travel_year || "")}`.trim();

  const rendered = renderOfficialLetterheadHtml({
    templateType,
    dealReferenceId: String(trip.deal_reference_id || ""),
    clientName: cust?.primary_name || "Valued Traveller",
    clientMobile: cust?.primary_mobile ?? null,
    clientEmail: cust?.primary_email ?? null,
    destination: String(trip.destination || "Curated Destination"),
    travelWindow,
    partySummary: `${String(trip.travel_party_type || "Family")} (${Number(trip.pax_adults ?? 2)}A${
      Number(trip.pax_children ?? 0) > 0 ? ` + ${Number(trip.pax_children)}C` : ""
    })`,
    quotePriceInr: Number(trip.quote_price ?? 0),
    amountReceivedInr: Number(trip.amount_received ?? 0),
    balanceDueInr: Number(trip.balance_due ?? 0),
    quoteExpiryDate: typeof trip.quote_expiry_date === "string" ? trip.quote_expiry_date : null,
    indicativeFlightsBand: body.indicativeFlightsBand ?? null,
    zohoInvoiceNumber: typeof trip.zoho_invoice_number === "string" ? trip.zoho_invoice_number : null,
    latestPayment: latestPay
      ? {
          trancheLabel: String(latestPay.tranche_label || "Payment"),
          amountInr: Number(latestPay.amount_inr ?? 0),
          paymentDate: String(latestPay.payment_date || ""),
          paymentMode: String(latestPay.payment_mode || ""),
          utrReference: typeof latestPay.utr_reference === "string" ? latestPay.utr_reference : null,
        }
      : null,
    customNotes: body.customNotes ?? null,
  });

  if (action === "send_email") {
    if (trip.is_archived || cust?.is_archived) {
      return NextResponse.json(
        { ok: false, message: "Cannot send email to an archived client or journey." },
        { status: 400 }
      );
    }
    if (!cust?.primary_email) {
      return NextResponse.json({ ok: false, message: "Client email is missing on this dossier." }, { status: 400 });
    }
    if (process.env.RESEND_API_KEY) {
      const fromEmail = process.env.JOURNEY_LEAD_FROM_EMAIL || "bookings@searchmyvacation.com";
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `Search My Vacation <${fromEmail}>`,
          to: [cust.primary_email],
          subject: rendered.subject,
          html: rendered.html,
        }),
        signal: AbortSignal.timeout(6000),
      });
      if (!emailRes.ok) {
        return NextResponse.json({ ok: false, message: "Failed to dispatch email via Resend." }, { status: 502 });
      }
    }
  }

  if (action !== "preview") {
    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: id,
      eventType: "TEMPLATE_SENT",
      actorId: caller.userId,
      actorName: caller.displayName || caller.email,
      comment: `Sent ${templateType} letterhead via ${action === "send_email" ? "Email" : action === "log_whatsapp" ? "WhatsApp" : "PDF Download"}.`,
      newState: { template_type: templateType, channel: action },
    });
  }

  return NextResponse.json({
    ok: true,
    subject: rendered.subject,
    html: rendered.html,
    whatsappText: rendered.whatsappText,
    clientMobile: cust?.primary_mobile ?? null,
    clientEmail: cust?.primary_email ?? null,
  });
}
