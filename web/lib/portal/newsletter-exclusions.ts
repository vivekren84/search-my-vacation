/**
 * Internal SMV mailboxes excluded from Newsletter & Seasonal Subscriber broadcasts (ACCT-06).
 *
 * Note (MH-05 / DPDP Act May 2027): Before the May 2027 DPDP enforcement deadline,
 * all existing non-DND CRM Master and Website Opt-In contacts remain eligible here.
 * Explicit granular opt-in enforcement will be tightened under MH-05.
 */
export const EXCLUDED_INTERNAL_NEWSLETTER_EMAILS: readonly string[] = [
  "bookings.searchmyvacation@gmail.com",
];

export const EXCLUDED_INTERNAL_NEWSLETTER_DOMAINS: readonly string[] = [
  "searchmyvacation.com",
];

export function isExcludedInternalNewsletterEmail(email: string | null | undefined): boolean {
  if (!email) return true;
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) return true;

  if (EXCLUDED_INTERNAL_NEWSLETTER_EMAILS.includes(normalized)) {
    return true;
  }

  const domain = normalized.split("@")[1] || "";
  return EXCLUDED_INTERNAL_NEWSLETTER_DOMAINS.some(
    (excludedDomain) => domain === excludedDomain || domain.endsWith(`.${excludedDomain}`)
  );
}
