import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";
import type { CustomerEnquirySummary } from "@/lib/customer-journeys/types";

export const runtime = "nodejs";

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const profile = await getCustomerWithPreferencesById(session.customerId);
  const config = getSupabaseAdminConfig();
  if (!profile || !config) {
    return NextResponse.json({ ok: true, enquiries: [] });
  }

  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
  };

  const verifiedMobile = profile.account.mobileE164;
  const verifiedEmail = profile.account.email;
  const enquiries: CustomerEnquirySummary[] = [];

  // 1. Match CRM trips by verified mobile or email via customers table
  const orFilters: string[] = [];
  if (verifiedMobile) orFilters.push(`primary_mobile.eq.${encodeURIComponent(verifiedMobile)}`);
  if (verifiedEmail) orFilters.push(`primary_email.ilike.${encodeURIComponent(verifiedEmail)}`);

  if (orFilters.length > 0) {
    try {
      const custRes = await fetch(
        `${config.projectUrl}/rest/v1/customers?or=(${orFilters.join(",")})&select=customer_code`,
        { method: "GET", headers, signal: AbortSignal.timeout(6000) }
      );
      if (custRes.ok) {
        const custRows = (await custRes.json()) as Array<{ customer_code: string }>;
        const codes = custRows.map((c) => c.customer_code).filter(Boolean);
        if (codes.length > 0) {
          const tripRes = await fetch(
            `${config.projectUrl}/rest/v1/trips?customer_code=in.(${codes
              .map((c) => `"${c}"`)
              .join(",")})&select=id,trip_reference_id,destination,stage,nights,party_type,adults,children,start_date,created_at&order=created_at.desc&limit=25`,
            { method: "GET", headers, signal: AbortSignal.timeout(6000) }
          );
          if (tripRes.ok) {
            const trips = (await tripRes.json()) as Array<Record<string, unknown>>;
            for (const t of trips) {
              enquiries.push({
                id: String(t.id),
                source: "trip",
                referenceId: String(t.trip_reference_id || ""),
                destination: String(t.destination || "Custom Journey"),
                stage: String(t.stage || "Enquiry"),
                nights: t.nights ? Number(t.nights) : undefined,
                travelMonth: t.start_date ? String(t.start_date).slice(0, 7) : undefined,
                partySummary: `${t.party_type || "Family"} (${Number(t.adults ?? 2)}A${
                  Number(t.children ?? 0) > 0 ? `, ${Number(t.children)}C` : ""
                })`,
                createdAt: String(t.created_at || new Date().toISOString()),
              });
            }
          }
        }
      }
    } catch {
      // Non-blocking fallback
    }
  }

  return NextResponse.json({ ok: true, enquiries });
}
