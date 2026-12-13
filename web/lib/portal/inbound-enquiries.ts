import { getSupabaseAdminConfig } from "@/lib/supabase/admin";

export type InboundEnquirySource =
  | "journey_passport"
  | "raahi_explorer"
  | "raahi_trip_pass"
  | "contact_enquiry";

export type InboundEnquiryStatus = "Unassigned" | "Claimed" | "Converted" | "Archived";

export interface InboundEnquiryRecord {
  id: string;
  source: InboundEnquirySource;
  status: InboundEnquiryStatus;
  source_ref_id: string | null;
  customer_account_id: string | null;
  workspace_customer_id: string | null;
  traveller_name: string;
  mobile_e164: string | null;
  email: string | null;
  destination_summary: string;
  travel_month: string | null;
  stay_category: string | null;
  adults_count: number;
  children_count: number;
  mood_signals: string[];
  payload: Record<string, unknown>;
  claimed_by_user_id: string | null;
  claimed_by_name?: string | null;
  claimed_at: string | null;
  converted_trip_id: string | null;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
}

export async function enqueueInboundEnquiry(params: {
  source: InboundEnquirySource;
  sourceRefId?: string | null;
  customerAccountId?: string | null;
  travellerName: string;
  mobileE164?: string | null;
  email?: string | null;
  destinationSummary: string;
  travelMonth?: string | null;
  stayCategory?: string | null;
  adultsCount?: number;
  childrenCount?: number;
  moodSignals?: string[];
  payload?: Record<string, unknown>;
}): Promise<void> {
  const config = getSupabaseAdminConfig();
  if (!config) return;
  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
  };

  try {
    let workspaceCustomerId: string | null = null;
    const filters: string[] = [];
    if (params.customerAccountId) {
      filters.push(`auth_user_id.eq.${encodeURIComponent(params.customerAccountId)}`);
    }
    const mobileDigits = params.mobileE164 ? params.mobileE164.replace(/\D/g, "").slice(-10) : "";
    if (mobileDigits.length >= 7) {
      filters.push(`primary_mobile.ilike.*${mobileDigits}`);
    }
    if (params.email) {
      filters.push(`primary_email.ilike.${encodeURIComponent(params.email.trim().toLowerCase())}`);
    }

    if (filters.length > 0) {
      const custRes = await fetch(
        `${config.projectUrl}/rest/v1/workspace_customers?or=(${filters.join(",")})&select=id&order=created_at.asc&limit=1`,
        { method: "GET", headers, signal: AbortSignal.timeout(4000) }
      );
      if (custRes.ok) {
        const rows = (await custRes.json()) as Array<{ id: string }>;
        workspaceCustomerId = rows[0]?.id ?? null;
      }
    }

    await fetch(`${config.projectUrl}/rest/v1/inbound_enquiries`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        source: params.source,
        status: "Unassigned",
        source_ref_id: params.sourceRefId ?? null,
        customer_account_id: params.customerAccountId ?? null,
        workspace_customer_id: workspaceCustomerId,
        traveller_name: params.travellerName.trim() || "Website Traveller",
        mobile_e164: params.mobileE164?.trim() || null,
        email: params.email?.trim().toLowerCase() || null,
        destination_summary: params.destinationSummary.trim() || "Open to Suggestions",
        travel_month: params.travelMonth?.trim() || null,
        stay_category: params.stayCategory?.trim() || null,
        adults_count: Math.max(1, params.adultsCount ?? 2),
        children_count: Math.max(0, params.childrenCount ?? 0),
        mood_signals: Array.isArray(params.moodSignals) ? params.moodSignals : [],
        payload: params.payload ?? {},
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Non-blocking inbound queue enqueue
  }
}
