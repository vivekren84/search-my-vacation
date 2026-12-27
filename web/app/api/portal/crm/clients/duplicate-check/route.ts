import { NextResponse } from "next/server";
import { clientCrmService } from "@/lib/staff-portal/crm/service";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { DEFAULT_PHONE_COUNTRY, normalizeE164, preNormalizePhoneInput } from "@/lib/phone/phone-normalization";
import { requireStaffCaller } from "@/lib/portal/trip-helpers";
import type { CountryCode } from "libphonenumber-js/max";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const email = searchParams.get("email")?.trim().toLowerCase();
    const phone = searchParams.get("phone")?.trim();
    const excludeId = searchParams.get("excludeId")?.trim() || "";
    const country = ((searchParams.get("country")?.trim().toUpperCase() || DEFAULT_PHONE_COUNTRY) as CountryCode);

    // 1. In-memory check (only when not editing an existing DB record)
    if (!excludeId) {
      const memResult = clientCrmService.detectDuplicate({ email, phone });
      if (memResult.hasDuplicate) {
        return NextResponse.json({
          ok: true,
          duplicate: { ...memResult, matchKind: "active_customer" },
        });
      }
    }

    // 2. Query Supabase workspace_customers (active + archived) & customer_accounts (AUTH-02)
    const config = getSupabaseAdminConfig();
    if (config && (phone || email)) {
      const { projectUrl, secretKey } = config;
      const headers = {
        apikey: secretKey,
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      };

      const normalizedPhone = phone
        ? normalizeE164(phone, country) || preNormalizePhoneInput(phone, country)
        : null;
      let queryFilter = "";

      if (normalizedPhone && normalizedPhone.startsWith("+")) {
        queryFilter = `or=(primary_mobile.eq.${encodeURIComponent(
          normalizedPhone
        )},secondary_mobile.eq.${encodeURIComponent(normalizedPhone)})`;
      } else if (email) {
        queryFilter = `primary_email=eq.${encodeURIComponent(email)}`;
      }

      if (queryFilter) {
        const excludeFilter = excludeId ? `&id=neq.${encodeURIComponent(excludeId)}` : "";
        const custRes = await fetch(
          `${projectUrl}/rest/v1/workspace_customers?${queryFilter}${excludeFilter}&select=*&limit=1`,
          { headers, signal: AbortSignal.timeout(5000) }
        );

        if (custRes.ok) {
          const found = await custRes.json();
          if (found && found.length > 0) {
            const customer = found[0];
            const isArchived = Boolean(customer.is_archived);
            const matchKind = isArchived ? "archived_customer" : "active_customer";

            // Fetch past trips for this customer
            const tripsRes = await fetch(
              `${projectUrl}/rest/v1/workspace_trips?customer_id=eq.${customer.id}&select=deal_reference_id,destination,travel_year,deal_stage,payment_status&order=travel_year.desc`,
              { headers, signal: AbortSignal.timeout(5000) }
            );

            const pastTrips: any[] = tripsRes.ok ? await tripsRes.json() : [];

            return NextResponse.json({
              ok: true,
              duplicate: {
                hasDuplicate: true,
                matchKind,
                isArchived,
                isDatabaseCustomer: true,
                matchedCustomerId: customer.id,
                matchedCustomerCode: customer.customer_code,
                matchedCustomerName: customer.primary_name,
                matchedMobile: customer.primary_mobile,
                secondaryMobile: customer.secondary_mobile,
                matchedEmail: customer.primary_email,
                pastTripsCount: pastTrips.length,
                pastTrips: pastTrips.map((t) => ({
                  dealReferenceId: t.deal_reference_id,
                  destination: t.destination,
                  travelYear: t.travel_year,
                  dealStage: t.deal_stage,
                  paymentStatus: t.payment_status,
                })),
                warningMessage: isArchived
                  ? `Found an archived client record for ${customer.primary_mobile || normalizedPhone}: ${customer.primary_name} (${customer.customer_code}).`
                  : `A client already exists with ${customer.primary_mobile || normalizedPhone}: ${customer.primary_name} (${customer.customer_code}).`,
              },
            });
          }
        }

        // 3. Check AUTH-02 self-registered website accounts (customer_accounts) with no CRM dossier yet
        if (!excludeId) {
          const authFilter =
            normalizedPhone && normalizedPhone.startsWith("+")
              ? `mobile_e164=eq.${encodeURIComponent(normalizedPhone)}`
              : email
                ? `email=eq.${encodeURIComponent(email)}`
                : "";
          if (authFilter) {
            const authRes = await fetch(
              `${projectUrl}/rest/v1/customer_accounts?${authFilter}&select=id,full_name,email,mobile_e164&limit=1`,
              { headers, signal: AbortSignal.timeout(5000) }
            );
            if (authRes.ok) {
              const authRows = (await authRes.json().catch(() => [])) as Array<{
                id: string;
                full_name: string;
                email: string | null;
                mobile_e164: string | null;
              }>;
              const acct = authRows[0];
              if (acct) {
                return NextResponse.json({
                  ok: true,
                  duplicate: {
                    hasDuplicate: true,
                    matchKind: "auth_account_only",
                    isAuthAccountOnly: true,
                    isDatabaseCustomer: false,
                    authAccountId: acct.id,
                    matchedCustomerName: acct.full_name,
                    matchedMobile: acct.mobile_e164,
                    matchedEmail: acct.email,
                    pastTripsCount: 0,
                    pastTrips: [],
                    warningMessage: `Existing website account found (${acct.full_name}${acct.email ? ` • ${acct.email}` : ""}) with no CRM dossier yet. Link this profile to unify website and CRM records.`,
                  },
                });
              }
            }
          }
        }
      }
    }

    return NextResponse.json({ ok: true, duplicate: { hasDuplicate: false } });
  } catch (err: any) {
    console.error("Duplicate check error:", err);
    return NextResponse.json(
      { ok: false, message: err.message || "Failed to check duplicates." },
      { status: 500 }
    );
  }
}
