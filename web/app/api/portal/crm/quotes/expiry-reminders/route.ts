import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, logTripEvent, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * CRM-17-08: 48-Hour Pre-Expiry Quote Reminder Job
 * Finds quotes expiring within 48 hours (quote_status = 'Sent', quote_48h_reminder_sent_at IS NULL),
 * sends Resend Email reminder, generates WhatsApp wa.me reminder payload, and logs audit event.
 */
export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  const cronSecret = request.headers.get("x-cron-secret");
  const isAuthorizedCron = Boolean(process.env.CRON_SECRET && cronSecret === process.env.CRON_SECRET);

  if (!caller.email && !isAuthorizedCron) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const plus2Iso = new Date(now.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);

  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?is_archived=eq.false&quote_status=eq.Sent&quote_48h_reminder_sent_at=is.null&quote_expiry_date=gte.${todayIso}&quote_expiry_date=lte.${plus2Iso}&select=id,deal_reference_id,destination,quote_price,quote_expiry_date,workspace_customers(primary_name,primary_email,primary_mobile,is_archived)`,
    { method: "GET", headers, signal: AbortSignal.timeout(6000) }
  );

  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to query expiring quotes" }, { status: 500 });
  }

  const trips = (await res.json()) as Array<Record<string, unknown>>;
  const reminders: Array<{
    tripId: string;
    dealReferenceId: string;
    emailSent: boolean;
    whatsappUrl: string;
  }> = [];

  const fromEmail = process.env.JOURNEY_LEAD_FROM_EMAIL || "bookings@searchmyvacation.com";

  for (const t of trips) {
    const tripId = String(t.id);
    const dealRef = String(t.deal_reference_id || "");
    const dest = String(t.destination || "Your Journey");
    const expiry = String(t.quote_expiry_date || "");
    const cust = t.workspace_customers as {
      primary_name?: string;
      primary_email?: string | null;
      primary_mobile?: string | null;
      is_archived?: boolean | null;
    } | null;

    if (cust?.is_archived) continue;

    const clientName = cust?.primary_name || "Traveller";
    let emailSent = false;

    if (cust?.primary_email && process.env.RESEND_API_KEY) {
      const emailRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `Search My Vacation <${fromEmail}>`,
          to: [cust.primary_email],
          subject: `Reminder: Your ${dest} Quotation (${dealRef}) Expires on ${expiry}`,
          html: `<p>Dear ${clientName},</p><p>This is a gentle reminder that your curated quotation for <strong>${dest}</strong> (${dealRef}) is valid until <strong>${expiry}</strong>.</p><p>Reply to this email or message your Journey Designer on WhatsApp if you would like us to lock in your arrangements.</p><p>Warm regards,<br/>Search My Vacation<br/><em>More than a trip, It’s an Experience.</em></p>`,
        }),
        signal: AbortSignal.timeout(5000),
      }).catch(() => null);
      emailSent = Boolean(emailRes?.ok);
    }

    const digits = (cust?.primary_mobile || "").replace(/\D/g, "");
    const waMsg = `Hello ${clientName}, gentle reminder that your Search My Vacation quotation for *${dest}* (${dealRef}) is valid until *${expiry}*. Let us know if you'd like to confirm!`;
    const whatsappUrl = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(waMsg)}`
      : `https://wa.me/?text=${encodeURIComponent(waMsg)}`;

    await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        quote_48h_reminder_sent_at: now.toISOString(),
        updated_at: now.toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    });

    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId,
      eventType: "QUOTE_48H_REMINDER_SENT",
      actorId: caller.userId ?? null,
      actorName: caller.displayName || caller.email || "System Scheduler",
      comment: `48h pre-expiry quote reminder processed (Email: ${emailSent ? "Sent" : "Skipped/Dry-Run"}, WhatsApp link ready).`,
    });

    reminders.push({ tripId, dealReferenceId: dealRef, emailSent, whatsappUrl });
  }

  return NextResponse.json({
    ok: true,
    processedCount: reminders.length,
    reminders,
  });
}
