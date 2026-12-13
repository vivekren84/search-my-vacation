import { buildTwoBucketSummary } from "./two-bucket-cost";

export type LetterheadTemplateType =
  | "quotation"
  | "booking_confirmation"
  | "payment_receipt";

export interface LetterheadRenderInput {
  templateType: LetterheadTemplateType;
  dealReferenceId: string;
  clientName: string;
  clientMobile?: string | null;
  clientEmail?: string | null;
  destination: string;
  travelWindow: string;
  partySummary: string;
  quotePriceInr: number;
  amountReceivedInr: number;
  balanceDueInr: number;
  quoteExpiryDate?: string | null;
  indicativeFlightsBand?: string | null;
  zohoInvoiceNumber?: string | null;
  latestPayment?: {
    trancheLabel: string;
    amountInr: number;
    paymentDate: string;
    paymentMode: string;
    utrReference?: string | null;
  } | null;
  customNotes?: string | null;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatInr(amount: number): string {
  return `₹${Math.max(0, Math.round(amount)).toLocaleString("en-IN")}`;
}

export function renderOfficialLetterheadHtml(input: LetterheadRenderInput): {
  subject: string;
  html: string;
  whatsappText: string;
} {
  const today = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const twoBucket = buildTwoBucketSummary({
    quotePriceInr: input.quotePriceInr,
    indicativeFlightsBand: input.indicativeFlightsBand,
  });

  let docTitle = "OFFICIAL QUOTATION";
  let subject = `Search My Vacation Quotation — ${input.dealReferenceId} (${input.destination})`;
  let bodySection = "";
  let whatsappText = "";

  if (input.templateType === "quotation") {
    docTitle = "CURATED JOURNEY QUOTATION";
    bodySection = `
      <div style="margin:18px 0;padding:16px;border:1px solid #E2E8F0;border-radius:8px;background:#F8FAFC;">
        <div style="font-size:12px;font-weight:700;color:#1E3A5F;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;">
          ${escapeHtml(twoBucket.bucket1Title)}
        </div>
        <div style="font-size:22px;font-weight:800;color:#0F172A;margin-bottom:6px;">
          ${formatInr(twoBucket.bucket1AmountInr)}
        </div>
        <p style="margin:0 0 12px;font-size:12px;color:#475569;line-height:1.5;">
          ${escapeHtml(twoBucket.bucket1Description)}
        </p>
        <div style="border-top:1px dashed #CBD5E1;padding-top:10px;">
          <div style="font-size:12px;font-weight:700;color:#1E3A5F;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:4px;">
            ${escapeHtml(twoBucket.bucket2Title)}
          </div>
          <p style="margin:0;font-size:12px;color:#475569;">${escapeHtml(twoBucket.bucket2Description)}</p>
        </div>
      </div>

      <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
        <tr>
          <td style="width:50%;vertical-align:top;padding-right:12px;">
            <strong style="color:#1E3A5F;">Protected Inclusions</strong>
            <ul style="margin:6px 0 0;padding-left:16px;color:#334155;line-height:1.6;">
              ${twoBucket.inclusions.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}
            </ul>
          </td>
          <td style="width:50%;vertical-align:top;padding-left:12px;">
            <strong style="color:#1E3A5F;">Explicit Exclusions</strong>
            <ul style="margin:6px 0 0;padding-left:16px;color:#334155;line-height:1.6;">
              ${twoBucket.exclusions.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}
            </ul>
          </td>
        </tr>
      </table>

      <p style="font-size:12px;color:#475569;margin:0 0 8px;">
        <strong>Estimated Out-of-Pocket Buffer:</strong> ${escapeHtml(twoBucket.outOfPocketBuffer)}
      </p>
      ${
        input.quoteExpiryDate
          ? `<p style="font-size:12px;color:#B45309;font-weight:700;margin:0;">Quote Validity / Expiry Date: ${escapeHtml(input.quoteExpiryDate)}</p>`
          : ""
      }
    `;
    whatsappText = `Hello ${input.clientName},\n\nHere is your Search My Vacation quotation for *${input.destination}* (${input.dealReferenceId}):\n• *All-In Curated Land Journey:* ${formatInr(twoBucket.bucket1AmountInr)}\n• *Indicative Flights/Train:* ${twoBucket.bucket2Description}\n${input.quoteExpiryDate ? `• *Valid Until:* ${input.quoteExpiryDate}\n` : ""}\nMore than a trip, It's an Experience.`;
  } else if (input.templateType === "booking_confirmation") {
    docTitle = "BOOKING CONFIRMATION & ADVANCE ACKNOWLEDGEMENT";
    subject = `Booking Confirmed — ${input.dealReferenceId} (${input.destination}) | Search My Vacation`;
    bodySection = `
      <p style="font-size:13px;color:#334155;line-height:1.6;margin:0 0 14px;">
        We are delighted to confirm your upcoming curated journey to <strong>${escapeHtml(input.destination)}</strong>.
        Your advance payment has been received and our team is finalizing your white-labeled confirmations.
      </p>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin:14px 0;border:1px solid #E2E8F0;">
        <tr style="background:#F8FAFC;">
          <td style="padding:10px;border-bottom:1px solid #E2E8F0;font-weight:700;color:#1E3A5F;">All-In Curated Land Journey Total</td>
          <td style="padding:10px;border-bottom:1px solid #E2E8F0;text-align:right;font-weight:700;">${formatInr(input.quotePriceInr)}</td>
        </tr>
        <tr>
          <td style="padding:10px;border-bottom:1px solid #E2E8F0;color:#15803D;font-weight:700;">Advance / Amount Received</td>
          <td style="padding:10px;border-bottom:1px solid #E2E8F0;text-align:right;color:#15803D;font-weight:700;">${formatInr(input.amountReceivedInr)}</td>
        </tr>
        <tr style="background:#FFFBEB;">
          <td style="padding:10px;font-weight:700;color:#B45309;">Balance Due</td>
          <td style="padding:10px;text-align:right;font-weight:800;color:#B45309;">${formatInr(input.balanceDueInr)}</td>
        </tr>
      </table>
      <p style="font-size:12px;color:#475569;margin:0;">
        <strong>Next Pre-Departure Milestones:</strong> White-labeled stay &amp; ground transport vouchers will sync automatically to your <em>My Journeys</em> workspace as they are confirmed.
      </p>
    `;
    whatsappText = `Hello ${input.clientName},\n\nYour *Search My Vacation* booking for *${input.destination}* (${input.dealReferenceId}) is *CONFIRMED*!\n• *Total Package:* ${formatInr(input.quotePriceInr)}\n• *Advance Received:* ${formatInr(input.amountReceivedInr)}\n• *Balance Due:* ${formatInr(input.balanceDueInr)}\n\nMore than a trip, It's an Experience.`;
  } else {
    docTitle = "OFFICIAL PAYMENT RECEIPT VOUCHER";
    subject = `Payment Receipt — ${input.dealReferenceId} (${input.destination}) | Search My Vacation`;
    const pay = input.latestPayment;
    bodySection = `
      <p style="font-size:13px;color:#334155;line-height:1.6;margin:0 0 14px;">
        Thank you for your payment towards Journey Reference <strong>${escapeHtml(input.dealReferenceId)}</strong>.
        Please find your official payment receipt summary below:
      </p>
      <table style="width:100%;border-collapse:collapse;font-size:12px;margin:14px 0;border:1px solid #E2E8F0;">
        <tr style="background:#F8FAFC;">
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-weight:700;">Receipt Date</td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;text-align:right;">${escapeHtml(pay?.paymentDate || today)}</td>
        </tr>
        <tr>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-weight:700;">Tranche / Payment Mode</td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;text-align:right;">${escapeHtml(pay ? `${pay.trancheLabel} (${pay.paymentMode}${pay.utrReference ? ` • UTR: ${pay.utrReference}` : ""})` : "Recorded Payment")}</td>
        </tr>
        <tr style="background:#ECFDF5;">
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;font-weight:700;color:#15803D;">Amount Received in Tranche</td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;text-align:right;font-weight:800;color:#15803D;">${formatInr(pay?.amountInr ?? input.amountReceivedInr)}</td>
        </tr>
        <tr>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;">Cumulative Amount Paid</td>
          <td style="padding:9px 10px;border-bottom:1px solid #E2E8F0;text-align:right;font-weight:700;">${formatInr(input.amountReceivedInr)}</td>
        </tr>
        <tr style="background:#FFFBEB;">
          <td style="padding:9px 10px;font-weight:700;color:#B45309;">Remaining Balance Due</td>
          <td style="padding:9px 10px;text-align:right;font-weight:800;color:#B45309;">${formatInr(input.balanceDueInr)}</td>
        </tr>
      </table>
      ${
        input.zohoInvoiceNumber
          ? `<p style="font-size:12px;color:#1E3A5F;font-weight:700;margin:0;">Zoho Tax Invoice Reference: ${escapeHtml(input.zohoInvoiceNumber)}</p>`
          : ""
      }
    `;
    whatsappText = `Hello ${input.clientName},\n\nThank you! We have received your payment of *${formatInr(pay?.amountInr ?? input.amountReceivedInr)}* for *${input.destination}* (${input.dealReferenceId}).\n• *Cumulative Paid:* ${formatInr(input.amountReceivedInr)}\n• *Balance Due:* ${formatInr(input.balanceDueInr)}\n${input.zohoInvoiceNumber ? `• *Tax Invoice:* ${input.zohoInvoiceNumber}\n` : ""}\nMore than a trip, It's an Experience.`;
  }

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <div style="max-width:740px;margin:20px auto;background:#FFFFFF;border:1px solid #E2E8F0;box-shadow:0 4px 24px rgba(15,23,42,0.08);position:relative;overflow:hidden;">
    <!-- Official Top Gold Bar + Left Navy Accent -->
    <div style="height:14px;background:#D89B38;position:relative;">
      <div style="position:absolute;left:52px;top:0;width:128px;height:36px;background:#1E3A5F;"></div>
    </div>

    <!-- Official Letterhead Header -->
    <div style="padding:28px 36px 18px;display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:16px;">
      <div>
        <div style="display:flex;align-items:center;gap:10px;">
          <div style="width:42px;height:42px;border-radius:999px;background:linear-gradient(135deg,#280336,#B72027,#F5951C);display:flex;align-items:center;justify-content:center;color:#FFFFFF;font-weight:900;font-size:14px;">SMV</div>
          <div>
            <div style="font-size:20px;font-weight:800;letter-spacing:0.06em;color:#1E3A5F;line-height:1.1;">SEARCH MY</div>
            <div style="font-size:15px;font-weight:600;letter-spacing:0.14em;color:#1E3A5F;">VACATION</div>
          </div>
        </div>
      </div>
      <div style="font-size:12px;color:#1E3A5F;line-height:1.7;text-align:right;">
        <div>+91 89258 38541/42/43/44</div>
        <div>bookings@searchmyvacation.com</div>
        <div>www.searchmyvacation.com</div>
      </div>
    </div>

    <div style="margin:0 36px;border-top:1.5px solid #475569;"></div>

    <!-- Document Content -->
    <div style="padding:24px 36px 36px;position:relative;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:16px;">
        <h1 style="margin:0;font-size:16px;font-weight:800;color:#1E3A5F;letter-spacing:0.04em;">${docTitle}</h1>
        <span style="font-size:12px;color:#64748B;">Date: ${escapeHtml(today)}</span>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px 16px;font-size:12px;background:#F8FAFC;padding:12px 14px;border-radius:8px;border:1px solid #E2E8F0;margin-bottom:18px;">
        <div><strong>Traveller:</strong> ${escapeHtml(input.clientName)}</div>
        <div><strong>Reference ID:</strong> ${escapeHtml(input.dealReferenceId)}</div>
        <div><strong>Destination:</strong> ${escapeHtml(input.destination)}</div>
        <div><strong>Travel Window:</strong> ${escapeHtml(input.travelWindow)}</div>
        <div><strong>Party Mix:</strong> ${escapeHtml(input.partySummary)}</div>
        ${input.clientMobile ? `<div><strong>Contact:</strong> ${escapeHtml(input.clientMobile)}</div>` : ""}
      </div>

      ${bodySection}

      ${
        input.customNotes
          ? `<div style="margin-top:14px;padding:10px 12px;border-left:3px solid #D89B38;background:#FFFBEB;font-size:12px;color:#334155;"><strong>Advisor Notes:</strong> ${escapeHtml(input.customNotes)}</div>`
          : ""
      }

      <div style="margin-top:28px;padding-top:14px;border-top:1px solid #E2E8F0;font-size:11px;color:#64748B;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
        <span><strong>Search My Vacation</strong> — <em>More than a trip, It’s an Experience.</em></span>
        <span>GST &amp; Terms apply as per standard SMV booking policy</span>
      </div>
    </div>

    <!-- Official Bottom Gold Bar + Left Navy Accent -->
    <div style="height:14px;background:#D89B38;position:relative;">
      <div style="position:absolute;left:52px;bottom:0;width:128px;height:28px;background:#1E3A5F;"></div>
    </div>
  </div>
</body>
</html>`;

  return { subject, html, whatsappText };
}
