import { getAdminHeaders, logTripEvent } from "@/lib/portal/trip-helpers";
export {
  READINESS_CHECKLIST_ITEMS,
  DEFAULT_READINESS_CHECKLIST,
  countChecklistReady,
  getIstDateIso,
  isTerminalTripRecord,
  isTripEligibleForT2Placard,
} from "@/shared/placard-rules";
import { getIstDateIso, isTerminalTripRecord } from "@/shared/placard-rules";

export async function resolvePlacardReminderRecipients(config: {
  projectUrl: string;
  secretKey: string;
}): Promise<string[]> {
  const envOverride = process.env.PLACARD_REMINDER_RECIPIENTS?.trim();
  if (envOverride) {
    return Array.from(
      new Set(
        envOverride
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter((e) => e.includes("@"))
      )
    );
  }

  const headers = getAdminHeaders(config.secretKey);
  const recipients = new Set<string>(["bookings@searchmyvacation.com"]);

  try {
    const [wuRes, authRes] = await Promise.all([
      fetch(`${config.projectUrl}/rest/v1/workspace_users?deactivated_at=is.null&select=user_id`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(5000),
      }),
      fetch(`${config.projectUrl}/auth/v1/admin/users?per_page=200`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(5000),
      }),
    ]);

    if (wuRes.ok && authRes.ok) {
      const wuRows = (await wuRes.json()) as Array<{ user_id?: string }>;
      const authData = (await authRes.json()) as {
        users?: Array<{ id?: string; email?: string; deleted_at?: string | null; banned_until?: string | null }>;
      };
      const activeIds = new Set(wuRows.map((r) => String(r.user_id || "")).filter(Boolean));
      for (const u of authData.users || []) {
        if (!u.id || !activeIds.has(u.id) || !u.email) continue;
        if (u.deleted_at) continue;
        if (u.banned_until && new Date(u.banned_until).getTime() > Date.now()) continue;
        const email = u.email.trim().toLowerCase();
        // Exclude QA test accounts; only real active internal staff + bookings@
        if (email.startsWith("qa-") && email.endsWith("@searchmyvacation.com")) continue;
        recipients.add(email);
      }
    }
  } catch {
    // Fallback to bookings@searchmyvacation.com if lookup fails
  }

  return Array.from(recipients);
}

export async function sendPlacardBackupEmailForTrip(params: {
  config: { projectUrl: string; secretKey: string };
  trip: {
    id: string;
    dealReferenceId: string;
    customerName: string;
    destination: string;
    startDate: string;
    leadOwnerName?: string | null;
    placardT2EmailSentAt?: string | null;
  };
  recipients: string[];
}): Promise<boolean> {
  if (params.trip.placardT2EmailSentAt) return false;
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (!resendApiKey || params.recipients.length === 0) return false;

  const fromEmail = process.env.JOURNEY_LEAD_FROM_EMAIL || "bookings@searchmyvacation.com";
  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.searchmyvacation.com").replace(/\/+$/, "");

  const subject = `Placard Reminder (T-2): ${params.trip.dealReferenceId} · ${params.trip.customerName} (${params.trip.destination})`;
  const html = `
    <div style="font-family:sans-serif;max-width:580px;margin:0 auto;padding:24px;background:#FAF7F1;color:#231F1D;border:1px solid #E4D2B5;border-radius:14px;">
      <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#F36523;">Pre-Departure Readiness (T-2)</p>
      <h2 style="margin:0 0 14px;color:#231F1D;">Is the placard sent?</h2>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">
        Travel starts on <strong>${params.trip.startDate}</strong> and <strong>Placard Sent</strong> is still marked pending.
      </p>
      <table style="width:100%;border-collapse:collapse;font-size:13px;background:#FFFFFF;border:1px solid #E4D2B5;border-radius:10px;">
        <tr><td style="padding:8px 12px;color:#5B3712;">Deal ID</td><td style="padding:8px 12px;font-weight:700;">${params.trip.dealReferenceId}</td></tr>
        <tr><td style="padding:8px 12px;color:#5B3712;">Client</td><td style="padding:8px 12px;font-weight:700;">${params.trip.customerName}</td></tr>
        <tr><td style="padding:8px 12px;color:#5B3712;">Destination</td><td style="padding:8px 12px;">${params.trip.destination}</td></tr>
        <tr><td style="padding:8px 12px;color:#5B3712;">Travel Start</td><td style="padding:8px 12px;">${params.trip.startDate}</td></tr>
        ${params.trip.leadOwnerName ? `<tr><td style="padding:8px 12px;color:#5B3712;">Lead Owner</td><td style="padding:8px 12px;">${params.trip.leadOwnerName}</td></tr>` : ""}
      </table>
      <p style="margin:18px 0 0;">
        <a href="${siteUrl}/portal/dashboard" style="display:inline-block;background:#F36523;color:#FFFFFF;padding:10px 22px;border-radius:9999px;font-size:12px;font-weight:700;text-decoration:none;">Open Staff Portal</a>
      </p>
      <p style="margin:16px 0 0;font-size:11px;color:#5B3712;">Search My Vacation · Automated T-2 Placard Check (reply-all keeps everyone on the same thread).</p>
    </div>
  `;

  const emailRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `Search My Vacation <${fromEmail}>`,
      to: params.recipients,
      subject,
      html,
    }),
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);

  if (!emailRes?.ok) return false;

  const headers = getAdminHeaders(params.config.secretKey);
  await fetch(
    `${params.config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(params.trip.id)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        placard_t2_email_sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    }
  ).catch(() => {});

  await logTripEvent({
    projectUrl: params.config.projectUrl,
    secretKey: params.config.secretKey,
    tripId: params.trip.id,
    actorName: "Placard T-2 Reminder",
    eventType: "placard_t2_email_sent",
    comment: `Sent T-2 placard backup reminder email to ${params.recipients.length} team recipients.`,
  });

  return true;
}
