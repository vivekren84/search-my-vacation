import { getAdminHeaders } from "@/lib/portal/trip-helpers";

export interface AdvisorWhatsAppContact {
  userId: string;
  displayName: string;
  email: string;
  phoneE164: string;
  role: string;
}

/**
 * Resolves active internal advisors from workspace_users + auth.users
 * (excluding deactivated, banned, deleted, and qa-* accounts) for 1-tap wa.me links
 * and future direct Meta WhatsApp Cloud API notifications.
 */
export async function fetchActiveAdvisorWhatsAppContacts(config: {
  projectUrl: string;
  secretKey: string;
}): Promise<AdvisorWhatsAppContact[]> {
  const headers = getAdminHeaders(config.secretKey);
  try {
    const [wuRes, authRes] = await Promise.all([
      fetch(
        `${config.projectUrl}/rest/v1/workspace_users?deactivated_at=is.null&select=user_id,display_name,role,registered_mobile`,
        { method: "GET", headers, signal: AbortSignal.timeout(5000) }
      ),
      fetch(`${config.projectUrl}/auth/v1/admin/users?per_page=200`, {
        method: "GET",
        headers,
        signal: AbortSignal.timeout(5000),
      }),
    ]);

    if (!wuRes.ok || !authRes.ok) return [];
    const wuRows = (await wuRes.json()) as Array<{
      user_id?: string;
      display_name?: string;
      role?: string;
      registered_mobile?: string | null;
    }>;
    const authData = (await authRes.json()) as {
      users?: Array<{
        id?: string;
        email?: string;
        phone?: string | null;
        deleted_at?: string | null;
        banned_until?: string | null;
        user_metadata?: { registered_mobile?: string | null; full_name?: string | null };
      }>;
    };

    const authMap = new Map(
      (authData.users || [])
        .filter((u) => {
          if (!u.id || !u.email) return false;
          if (u.deleted_at) return false;
          if (u.banned_until && new Date(u.banned_until).getTime() > Date.now()) return false;
          const email = u.email.trim().toLowerCase();
          if (email.startsWith("qa-") && email.endsWith("@searchmyvacation.com")) return false;
          return true;
        })
        .map((u) => [
          u.id!,
          {
            email: u.email!.trim().toLowerCase(),
            phone: u.user_metadata?.registered_mobile || u.phone || null,
          },
        ])
    );

    const contacts: AdvisorWhatsAppContact[] = [];
    for (const row of wuRows) {
      const uid = String(row.user_id || "");
      const auth = authMap.get(uid);
      if (!auth) continue;
      const rawPhone = (row.registered_mobile || auth.phone || "").trim();
      const digits = rawPhone.replace(/\D/g, "");
      if (digits.length < 10) continue;
      const normalizedE164 = rawPhone.startsWith("+")
        ? `+${digits}`
        : digits.length === 10
        ? `+91${digits}`
        : `+${digits}`;

      contacts.push({
        userId: uid,
        displayName: (row.display_name || auth.email.split("@")[0]).trim(),
        email: auth.email,
        phoneE164: normalizedE164,
        role: String(row.role || "advisor"),
      });
    }

    return contacts.sort((a, b) => a.displayName.localeCompare(b.displayName));
  } catch {
    return [];
  }
}

export function buildWaMeUrl(phoneE164: string, message: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function buildPlacardWhatsAppText(params: {
  dealReferenceId: string;
  customerName: string;
  destination: string;
  startDate: string;
  leadOwnerName?: string | null;
}): string {
  return [
    `*Placard Reminder (T-2)*`,
    `Deal: *${params.dealReferenceId}*`,
    `Guest: ${params.customerName}`,
    `Destination: ${params.destination}`,
    `Start Date: ${params.startDate || "TBD"}`,
    `Owner: ${params.leadOwnerName || "Unassigned"}`,
    ``,
    `Is the placard sent? Please update in the SMV Portal.`,
  ].join("\n");
}

export function buildDepartureCheckWhatsAppText(params: {
  dealReferenceId: string;
  customerName: string;
  destination: string;
  endDate: string;
  leadOwnerName?: string | null;
}): string {
  return [
    `*Departure Check-In (Final Day)*`,
    `Deal: *${params.dealReferenceId}*`,
    `Guest: ${params.customerName}`,
    `Destination: ${params.destination}`,
    `End Date: ${params.endDate || "Today"}`,
    `Owner: ${params.leadOwnerName || "Unassigned"}`,
    ``,
    `Have the guests departed from ${params.destination}? Please confirm in the SMV Portal.`,
  ].join("\n");
}
