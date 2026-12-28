import { dispatchRoleTargetedPushEvent } from "@/lib/portal/push-events";

export interface NotifyTestimonialInput {
  source: "google_business" | "google_form" | "manual";
  authorName: string;
  destinationOrTrip?: string | null;
  rating: number;
  reviewText: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sends a moderation alert email strictly to the configured Super Admin email
 * when a new pending traveler review is ingested.
 */
export async function notifySuperAdminNewTestimonial(
  input: NotifyTestimonialInput
): Promise<boolean> {
  void dispatchRoleTargetedPushEvent({
    roles: ["super_admin"],
    alertType: "pending_testimonial",
    entityId: `${input.source}-${Date.now()}`,
    priority: "standard",
    safeTitle: "Traveller Review Pending",
    safeBody: "New traveller review awaiting moderation — tap to review",
    route: "/(tabs)/tasks",
  });

  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) return false;

  const superAdminEmail =
    (process.env.SUPER_ADMIN_EMAIL || "vivek@searchmyvacation.com").trim().toLowerCase();
  const fromEmail =
    process.env.JOURNEY_LEAD_FROM_EMAIL || "bookings@searchmyvacation.com";
  const baseUrl = (
    process.env.NEXT_PUBLIC_SITE_URL || "https://www.searchmyvacation.com"
  ).replace(/\/+$/, "");

  const ratingNum = Math.min(5, Math.max(1, Math.round(Number(input.rating) || 5)));
  const stars = "★".repeat(ratingNum) + "☆".repeat(5 - ratingNum);
  const sourceLabel =
    input.source === "google_business"
      ? "Google Business Review"
      : input.source === "google_form"
      ? "Google Feedback Form"
      : "Manual Entry";

  const reviewLink = `${baseUrl}/portal/dashboard?open_testimonials=1`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `Search My Vacation <${fromEmail}>`,
        to: [superAdminEmail],
        subject: `[SMV Action Required] New Traveler Review from ${input.authorName} (${ratingNum}★)`,
        html: `
          <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; background-color: #12395B; color: #FFFFFF; border-radius: 16px; overflow: hidden; border: 1px solid rgba(255,255,255,0.12);">
            <div style="padding: 24px 28px; background-color: #0D2A44; border-bottom: 1px solid rgba(255,255,255,0.1);">
              <p style="margin: 0; color: #F5951C; font-size: 11px; letter-spacing: 1.5px; text-transform: uppercase; font-weight: 700;">
                Search My Vacation · Super Admin Moderation
              </p>
              <h1 style="margin: 6px 0 0; font-size: 18px; color: #FFFFFF; font-weight: 700;">
                New Traveler Review Pending Approval
              </h1>
            </div>
            <div style="padding: 24px 28px; background-color: #FFFFFF; color: #1E293B;">
              <div style="margin-bottom: 14px;">
                <span style="display: inline-block; padding: 4px 10px; border-radius: 999px; background-color: #FEF3C7; color: #92400E; font-size: 11px; font-weight: 700;">
                  ${escapeHtml(sourceLabel)}
                </span>
                ${
                  input.destinationOrTrip
                    ? `<span style="display: inline-block; margin-left: 8px; padding: 4px 10px; border-radius: 999px; background-color: #E0F2FE; color: #075985; font-size: 11px; font-weight: 700;">${escapeHtml(input.destinationOrTrip)}</span>`
                    : ""
                }
              </div>
              <p style="margin: 0 0 6px; font-size: 14px; font-weight: 700; color: #0F172A;">
                ${escapeHtml(input.authorName)} &nbsp; <span style="color: #F5951C;">${stars}</span>
              </p>
              <div style="margin: 14px 0 22px; padding: 14px 16px; border-left: 4px solid #F5951C; background-color: #F8FAFC; border-radius: 6px; font-size: 14px; line-height: 1.6; color: #334155;">
                "${escapeHtml(input.reviewText)}"
              </div>
              <a href="${escapeHtml(reviewLink)}" style="display: inline-block; padding: 12px 22px; border-radius: 10px; background-color: #F5951C; color: #0F172A; text-decoration: none; font-weight: 700; font-size: 13px;">
                Review &amp; Approve in Portal →
              </a>
            </div>
          </div>
        `,
      }),
      signal: AbortSignal.timeout(8000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
