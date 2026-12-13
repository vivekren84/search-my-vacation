import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildTwoBucketSummary } from "./two-bucket-cost";

let cachedLogoDataUri: string | null = null;

function getSmvLogoDataUri(): string {
  if (cachedLogoDataUri !== null) return cachedLogoDataUri;
  const candidates = [
    join(process.cwd(), "public/brand/official/logo_wbg.png"),
    join(process.cwd(), "web/public/brand/official/logo_wbg.png"),
    join(process.cwd(), "public/logos/smv-logo.png"),
    join(process.cwd(), "public/brand/icons/smv-icon-master.svg"),
  ];
  for (const p of candidates) {
    try {
      const buf = readFileSync(p);
      const mime = p.endsWith(".svg") ? "image/svg+xml" : "image/png";
      cachedLogoDataUri = `data:${mime};base64,${buf.toString("base64")}`;
      return cachedLogoDataUri;
    } catch {
      // try next candidate
    }
  }
  cachedLogoDataUri = "https://www.searchmyvacation.com/brand/official/logo_wbg.png";
  return cachedLogoDataUri;
}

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

  const logoUri = getSmvLogoDataUri();
  const phoneSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="#1E3A5F" style="vertical-align:middle;margin-right:8px;"><path d="M6.62 10.79a15.05 15.05 0 006.59 6.59l2.2-2.2a1 1 0 011.01-.24c1.12.37 2.33.57 3.58.57a1 1 0 011 1V20a1 1 0 01-1 1C10.61 21 3 13.39 3 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.46.57 3.58a1 1 0 01-.25 1.01l-2.2 2.2z"/></svg>`;
  const mailSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="#1E3A5F" style="vertical-align:middle;margin-right:8px;"><path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>`;
  const globeSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1E3A5F" stroke-width="2" style="vertical-align:middle;margin-right:8px;"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>`;

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8" /></head>
<body style="margin:0;padding:0;background:#F1F5F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0F172A;">
  <div style="max-width:740px;margin:20px auto;background:#F8FAFC;border:1px solid #E2E8F0;box-shadow:0 4px 24px rgba(15,23,42,0.08);position:relative;overflow:hidden;">
    <!-- Official Top Gold Bar + Left Navy Accent -->
    <div style="height:16px;background:#D89B38;position:relative;">
      <div style="position:absolute;left:56px;top:0;width:142px;height:44px;background:#1E3A5F;"></div>
    </div>

    <!-- Official Letterhead Header (Matches Official SMV Letter Pad PDF) -->
    <div style="padding:36px 40px 18px;display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:16px;">
      <div style="text-align:center;min-width:174px;">
        <img src="${logoUri}" alt="Search My Vacation" style="width:94px;height:auto;object-fit:contain;display:block;margin:0 auto 6px;" />
        <div style="font-size:20px;font-weight:800;letter-spacing:0.06em;color:#1E3A5F;line-height:1.15;">SEARCH MY</div>
        <div style="font-size:15px;font-weight:500;letter-spacing:0.16em;color:#1E3A5F;margin-top:2px;">VACATION</div>
      </div>
      <div style="font-size:13px;color:#0F172A;line-height:2.0;text-align:left;">
        <div>${phoneSvg}+91 89258 38541/42/43/44</div>
        <div>${mailSvg}bookings@searchmyvacation.com</div>
        <div>${globeSvg}www.searchmyvacation.com</div>
      </div>
    </div>

    <div style="margin:0 40px;border-top:1.5px solid #475569;"></div>

    <!-- Subtle Bottom-Right Official Watermark -->
    <img src="${logoUri}" alt="" style="position:absolute;right:-18px;bottom:8px;width:190px;height:190px;opacity:0.10;pointer-events:none;object-fit:contain;" />

    <!-- Document Content -->
    <div style="padding:24px 40px 44px;position:relative;z-index:1;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:16px;">
        <h1 style="margin:0;font-size:16px;font-weight:800;color:#1E3A5F;letter-spacing:0.04em;">${docTitle}</h1>
        <span style="font-size:12px;color:#64748B;">Date: ${escapeHtml(today)}</span>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px 16px;font-size:12px;background:#FFFFFF;padding:12px 14px;border-radius:8px;border:1px solid #E2E8F0;margin-bottom:18px;">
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
    <div style="height:16px;background:#D89B38;position:relative;">
      <div style="position:absolute;left:56px;bottom:0;width:142px;height:28px;background:#1E3A5F;"></div>
    </div>
  </div>
</body>
</html>`;

  return { subject, html, whatsappText };
}
