import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { hasProhibitedBrandTerm, noStoreJson, requireStaffCaller } from "@/lib/portal/trip-helpers";
import {
  validateDobBounds,
  validateEmailWithTypoHint,
  validateMobileE164,
  validatePassportNumber,
  validatePersonName,
  validateSecondaryPhone,
} from "@/lib/validations/household";
import type { CountryCode } from "libphonenumber-js/max";

export const runtime = "nodejs";

/**
 * GET /api/portal/crm/customers
 * Returns customer master list with linked trips count
 */
export async function GET(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get("query")?.trim().toLowerCase();

    const config = getSupabaseAdminConfig();
    if (!config) {
      return noStoreJson(
        { ok: false, message: "Database configuration missing." },
        { status: 500 }
      );
    }

    const { projectUrl, secretKey } = config;
    const headers = {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    };

    const includeArchived = searchParams.get("includeArchived") === "true";

    // 1. Fetch Customers & sync any unsynced customer_accounts (e.g. Google Sign-In portal users)
    const [custRes, portalAccRes] = await Promise.all([
      fetch(
        `${projectUrl}/rest/v1/workspace_customers?${includeArchived ? "" : "is_archived=eq.false&"}select=id,customer_code,primary_name,primary_mobile,secondary_mobile,primary_email,city_of_residence,state_of_residence,preferred_departure_city,date_of_birth,gender,passport_number,passport_expiry_date,preferred_stay_category,dietary_notes,mobility_notes,auth_user_id,is_archived,zoho_synced,needs_contact_enrichment,metadata,created_at,updated_at&order=created_at.desc`,
        {
          headers,
          signal: AbortSignal.timeout(6000),
        }
      ),
      fetch(
        `${projectUrl}/rest/v1/customer_accounts?select=id,full_name,email,mobile_e164,auth_provider,created_at&limit=500`,
        { headers, signal: AbortSignal.timeout(5000) }
      ),
    ]);

    if (!custRes.ok) {
      const errText = await custRes.text();
      return noStoreJson(
        { ok: false, message: `Failed to query customers: ${errText}` },
        { status: 502 }
      );
    }

    let customers: any[] = await custRes.json();

    if (portalAccRes.ok) {
      const portalAccounts: Array<{
        id: string;
        full_name?: string | null;
        email?: string | null;
        mobile_e164?: string | null;
        auth_provider?: string | null;
      }> = await portalAccRes.json();

      const existingEmails = new Set(
        customers.map((c) => (c.primary_email || "").trim().toLowerCase()).filter(Boolean)
      );
      const existingMobiles = new Set(
        customers
          .map((c) => (c.primary_mobile || "").replace(/\D/g, "").slice(-10))
          .filter((d) => d.length >= 7)
      );

      const missingAccounts = portalAccounts.filter((acc) => {
        const em = (acc.email || "").trim().toLowerCase();
        const mob = (acc.mobile_e164 || "").replace(/\D/g, "").slice(-10);
        if (em && existingEmails.has(em)) return false;
        if (mob.length >= 7 && existingMobiles.has(mob)) return false;
        return Boolean(em || mob);
      });

      if (missingAccounts.length > 0) {
        const insertedRows = await Promise.all(
          missingAccounts.map(async (acc) => {
            try {
              const ins = await fetch(`${projectUrl}/rest/v1/workspace_customers`, {
                method: "POST",
                headers: { ...headers, Prefer: "return=representation" },
                body: JSON.stringify({
                  primary_name:
                    (acc.full_name || "").trim() ||
                    (acc.email || "").split("@")[0] ||
                    "Portal Traveller",
                  primary_mobile: acc.mobile_e164?.trim() || null,
                  primary_email: acc.email?.trim().toLowerCase() || null,
                  zoho_synced: false,
                  needs_contact_enrichment: !acc.mobile_e164,
                  metadata: {
                    source: acc.auth_provider === "google" ? "google_oauth" : "customer_portal",
                    customer_account_id: acc.id,
                  },
                }),
                signal: AbortSignal.timeout(4500),
              });
              if (ins.ok) {
                const rows = await ins.json();
                return Array.isArray(rows) ? rows[0] : null;
              }
            } catch {
              // Ignore unique conflicts from concurrent requests
            }
            return null;
          })
        );
        const newlyInserted = insertedRows.filter(Boolean);
        if (newlyInserted.length > 0) {
          customers = [...newlyInserted, ...customers];
        }
      }
    }

    // 2. Fetch Trips for count & summary
    const tripsRes = await fetch(
      `${projectUrl}/rest/v1/workspace_trips?select=id,customer_id,deal_reference_id,destination,travel_year,deal_stage,payment_status,trip_status,quote_price&order=travel_year.desc`,
      { headers, signal: AbortSignal.timeout(6000) }
    );

    const trips: any[] = tripsRes.ok ? await tripsRes.json() : [];

    // Map trips by customer_id
    const tripsByCust = new Map<string, any[]>();
    for (const t of trips) {
      if (!tripsByCust.has(t.customer_id)) {
        tripsByCust.set(t.customer_id, []);
      }
      tripsByCust.get(t.customer_id)!.push(t);
    }

    const customerItems = customers.map((c) => {
      const custTrips = tripsByCust.get(c.id) || [];
      return {
        id: c.id,
        customerCode: c.customer_code,
        primaryName: c.primary_name,
        primaryMobile: c.primary_mobile,
        secondaryMobile: c.secondary_mobile,
        primaryEmail: c.primary_email,
        contacts: Array.isArray(c.contacts) ? c.contacts : [],
        zohoSynced: c.zoho_synced,
        needsContactEnrichment: c.needs_contact_enrichment,
        tripsCount: custTrips.length,
        recentTrips: custTrips.slice(0, 3).map((t) => ({
          dealReferenceId: t.deal_reference_id,
          destination: t.destination,
          travelYear: t.travel_year,
          dealStage: t.deal_stage,
          paymentStatus: t.payment_status,
          tripStatus: t.trip_status,
        })),
        createdAt: c.created_at,
        updatedAt: c.updated_at,
      };
    });

    // Optional query filtering
    const filtered = query
      ? customerItems.filter(
          (c) =>
            c.primaryName.toLowerCase().includes(query) ||
            c.customerCode.toLowerCase().includes(query) ||
            (c.primaryMobile && c.primaryMobile.includes(query)) ||
            (c.secondaryMobile && c.secondaryMobile.includes(query)) ||
            (c.primaryEmail && c.primaryEmail.toLowerCase().includes(query))
        )
      : customerItems;

    return noStoreJson({ ok: true, customers: filtered });
  } catch (err: any) {
    console.error("Customers GET error:", err);
    return noStoreJson(
      { ok: false, message: err.message || "Failed to load customers." },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/portal/crm/customers
 * Updates customer master contact details (primary_name, primary_mobile, secondary_mobile, primary_email).
 */
export async function PATCH(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();
    const {
      id,
      customerCode,
      customer_code,
      primaryName,
      primaryMobile,
      secondaryMobile,
      primaryEmail,
      contacts,
      needsContactEnrichment,
      dob,
      passportNumber,
      passportExpiryDate,
      isArchived,
    } = body;

    if (customerCode !== undefined || customer_code !== undefined) {
      return noStoreJson(
        { ok: false, message: "System Integrity Guardrail: customer_code (CUST-XXXXX) is immutable." },
        { status: 400 }
      );
    }

    if (!id || typeof id !== "string") {
      return noStoreJson(
        { ok: false, message: "Customer ID is required for updates." },
        { status: 400 }
      );
    }

    const nameCheck = validatePersonName(primaryName || "");
    if (!nameCheck.ok) {
      return noStoreJson({ ok: false, message: nameCheck.message }, { status: 400 });
    }

    const payloadStr = JSON.stringify(body).toLowerCase();
    if (/\bluxury\b/.test(payloadStr)) {
      return noStoreJson(
        {
          ok: false,
          message:
            "Brand Tone Guardrail: Prohibited terminology detected. Use terms like premier, artisanal, bespoke, or high-touch.",
        },
        { status: 400 }
      );
    }

    const config = getSupabaseAdminConfig();
    if (!config) {
      return noStoreJson(
        { ok: false, message: "Database configuration missing." },
        { status: 500 }
      );
    }

    const { projectUrl, secretKey } = config;
    const headers = {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };

    let cleanedPrimaryMobile: string | null = null;
    if (primaryMobile && String(primaryMobile).trim()) {
      const m1 = validateMobileE164(primaryMobile);
      if (!m1.ok) return noStoreJson({ ok: false, message: m1.message }, { status: 400 });
      cleanedPrimaryMobile = m1.e164;
    }

    let cleanedSecondaryMobile: string | null = null;
    if (secondaryMobile && String(secondaryMobile).trim()) {
      const m2 = validateSecondaryPhone(secondaryMobile);
      if (!m2.ok) return noStoreJson({ ok: false, message: `Secondary contact: ${m2.message}` }, { status: 400 });
      cleanedSecondaryMobile = m2.e164;
    }

    if (
      cleanedPrimaryMobile &&
      cleanedSecondaryMobile &&
      cleanedPrimaryMobile.replace(/\D/g, "") === cleanedSecondaryMobile.replace(/\D/g, "")
    ) {
      return noStoreJson(
        { ok: false, message: "Secondary mobile must be different from primary mobile." },
        { status: 400 }
      );
    }

    const emailCheck = validateEmailWithTypoHint(primaryEmail);
    if (!emailCheck.ok) {
      return noStoreJson({ ok: false, message: emailCheck.message }, { status: 400 });
    }
    const cleanedEmail = emailCheck.email || null;

    const dobCheck = validateDobBounds(dob);
    if (!dobCheck.ok) {
      return noStoreJson({ ok: false, message: dobCheck.message }, { status: 400 });
    }

    const passCheck = validatePassportNumber(passportNumber);
    if (!passCheck.ok) {
      return noStoreJson({ ok: false, message: passCheck.message }, { status: 400 });
    }

    const cleanedContacts = Array.isArray(contacts) ? contacts.slice(0, 2) : undefined;

    const patchPayload: Record<string, any> = {
      primary_name: nameCheck.sanitized,
      primary_mobile: cleanedPrimaryMobile,
      secondary_mobile: cleanedSecondaryMobile,
      primary_email: cleanedEmail,
      ...(dob !== undefined ? { dob: dobCheck.dob } : {}),
      ...(passportNumber !== undefined ? { passport_number: passCheck.passportNumber || null } : {}),
      ...(passportExpiryDate !== undefined ? { passport_expiry_date: passportExpiryDate?.trim() || null } : {}),
      ...(typeof isArchived === "boolean" ? { is_archived: isArchived } : {}),
      ...(cleanedContacts !== undefined ? { contacts: cleanedContacts } : {}),
      updated_at: new Date().toISOString(),
    };

    if (typeof needsContactEnrichment === "boolean") {
      patchPayload.needs_contact_enrichment = needsContactEnrichment;
    } else if (cleanedPrimaryMobile || cleanedEmail) {
      patchPayload.needs_contact_enrichment = false;
    }

    if (cleanedPrimaryMobile) {
      const conflictRes = await fetch(
        `${projectUrl}/rest/v1/workspace_customers?primary_mobile=eq.${encodeURIComponent(cleanedPrimaryMobile)}&id=neq.${encodeURIComponent(id)}&select=id,customer_code,primary_name,is_archived&limit=1`,
        { method: "GET", headers, signal: AbortSignal.timeout(4000) }
      );
      if (conflictRes.ok) {
        const conflictRows = (await conflictRes.json().catch(() => [])) as Array<{
          id: string;
          customer_code: string;
          primary_name: string;
          is_archived?: boolean;
        }>;
        if (conflictRows[0]) {
          return noStoreJson(
            {
              ok: false,
              conflictType: conflictRows[0].is_archived ? "archived_customer" : "active_customer",
              match: conflictRows[0],
              message: `Another client (${conflictRows[0].primary_name} • ${conflictRows[0].customer_code}) already uses ${cleanedPrimaryMobile}.`,
            },
            { status: 409 }
          );
        }
      }
    }

    const res = await fetch(
      `${projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify(patchPayload),
        signal: AbortSignal.timeout(6000),
      }
    );

    if (!res.ok) {
      const errText = await res.text();
      if (res.status === 409 || errText.includes("23505") || errText.includes("idx_workspace_customers_primary_mobile")) {
        return noStoreJson(
          {
            ok: false,
            message: "Another customer profile already uses this primary mobile number.",
          },
          { status: 409 }
        );
      }
      return noStoreJson(
        { ok: false, message: `Failed to update customer: ${errText}` },
        { status: 502 }
      );
    }

    const updated = await res.json();
    return noStoreJson({
      ok: true,
      customer: updated[0] || null,
      emailTypoHint: emailCheck.typoHint || null,
      message: "Customer master dossier updated successfully.",
    });
  } catch (err: any) {
    console.error("Customers PATCH error:", err);
    return noStoreJson(
      { ok: false, message: err.message || "Failed to update customer." },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/portal/crm/customers?id=...
 * R162-05: Soft-Archive Protection — blocks hard deletion if customer has linked trips.
 */
export async function DELETE(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return noStoreJson({ ok: false, message: "Customer ID is required." }, { status: 400 });
    }
    const config = getSupabaseAdminConfig();
    if (!config) {
      return noStoreJson({ ok: false, message: "Database configuration missing." }, { status: 500 });
    }
    const headers = {
      apikey: config.secretKey,
      Authorization: `Bearer ${config.secretKey}`,
      "Content-Type": "application/json",
    };

    const tripsRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?customer_id=eq.${encodeURIComponent(id)}&select=id&limit=1`,
      { headers, signal: AbortSignal.timeout(4000) }
    );
    const linkedTrips = tripsRes.ok ? ((await tripsRes.json()) as Array<{ id: string }>) : [];
    if (linkedTrips.length > 0) {
      return noStoreJson(
        {
          ok: false,
          message:
            "Cannot hard-delete a customer with linked journeys or financial records. Use Archive Customer instead.",
        },
        { status: 409 }
      );
    }

    await fetch(`${config.projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ is_archived: true, updated_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(5000),
    });

    return noStoreJson({ ok: true, message: "Customer archived." });
  } catch (err: any) {
    return noStoreJson({ ok: false, message: err.message || "Failed to archive customer." }, { status: 500 });
  }
}

/**
 * POST /api/portal/crm/customers
 * R1712-01: Create or match a workspace_customers (CUST-XXXXX) master record ONLY,
 * without auto-creating a phantom workspace_trips / workspace_deals record.
 */
export async function POST(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();

    if (body.customerCode !== undefined || body.customer_code !== undefined) {
      return noStoreJson(
        { ok: false, message: "System Integrity Guardrail: customer_code (CUST-XXXXX) is auto-sequenced." },
        { status: 400 }
      );
    }

    if (hasProhibitedBrandTerm(body)) {
      return noStoreJson(
        {
          ok: false,
          message:
            "Brand Tone Guardrail: Prohibited terminology detected. Use terms like premier, artisanal, bespoke, or high-touch.",
        },
        { status: 400 }
      );
    }

    const nameCheck = validatePersonName(body.primaryName);
    if (!nameCheck.ok) {
      return noStoreJson({ ok: false, message: nameCheck.message }, { status: 400 });
    }

    const defaultCountry = (
      typeof body.defaultCountry === "string" && body.defaultCountry.trim()
        ? body.defaultCountry.trim().toUpperCase()
        : "IN"
    ) as CountryCode;

    let cleanedPrimaryMobile: string | null = null;
    if (body.primaryMobile && String(body.primaryMobile).trim()) {
      const m1 = validateMobileE164(body.primaryMobile, defaultCountry);
      if (!m1.ok) return noStoreJson({ ok: false, message: m1.message }, { status: 400 });
      cleanedPrimaryMobile = m1.e164;
    }

    let cleanedSecondaryMobile: string | null = null;
    if (body.secondaryMobile && String(body.secondaryMobile).trim()) {
      const m2 = validateSecondaryPhone(body.secondaryMobile, defaultCountry);
      if (!m2.ok) return noStoreJson({ ok: false, message: `Secondary contact: ${m2.message}` }, { status: 400 });
      cleanedSecondaryMobile = m2.e164;
    }

    const emailCheck = validateEmailWithTypoHint(body.primaryEmail);
    if (!emailCheck.ok) {
      return noStoreJson({ ok: false, message: emailCheck.message }, { status: 400 });
    }
    const cleanedEmail = emailCheck.email || null;

    const config = getSupabaseAdminConfig();
    if (!config) {
      return noStoreJson(
        { ok: false, message: "Database configuration missing." },
        { status: 500 }
      );
    }

    const { projectUrl, secretKey } = config;
    const headers = {
      apikey: secretKey,
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    };

    if (body.customerId) {
      const existingRes = await fetch(
        `${projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(String(body.customerId))}&limit=1`,
        { method: "GET", headers, signal: AbortSignal.timeout(4000) }
      );
      if (existingRes.ok) {
        const rows = (await existingRes.json()) as any[];
        if (rows[0]) {
          return noStoreJson({
            ok: true,
            existing: true,
            id: rows[0].id,
            customerCode: rows[0].customer_code,
            customer: rows[0],
          });
        }
      }
    }

    if (cleanedPrimaryMobile) {
      const dupRes = await fetch(
        `${projectUrl}/rest/v1/workspace_customers?primary_mobile=eq.${encodeURIComponent(cleanedPrimaryMobile)}&select=id,customer_code,primary_name,primary_mobile,is_archived&limit=1`,
        { method: "GET", headers, signal: AbortSignal.timeout(4000) }
      );
      if (dupRes.ok) {
        const dupRows = (await dupRes.json().catch(() => [])) as Array<{
          id: string;
          customer_code: string;
          primary_name: string;
          primary_mobile: string;
          is_archived?: boolean;
        }>;
        if (dupRows[0]) {
          return noStoreJson(
            {
              ok: false,
              conflictType: dupRows[0].is_archived ? "archived_customer" : "active_customer",
              match: dupRows[0],
              message: dupRows[0].is_archived
                ? `Found an archived client record for ${cleanedPrimaryMobile}: ${dupRows[0].primary_name} (${dupRows[0].customer_code}).`
                : `A client already exists with ${cleanedPrimaryMobile}: ${dupRows[0].primary_name} (${dupRows[0].customer_code}).`,
            },
            { status: 409 }
          );
        }
      }
    }

    const insRes = await fetch(`${projectUrl}/rest/v1/workspace_customers`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        primary_name: nameCheck.sanitized,
        primary_mobile: cleanedPrimaryMobile,
        secondary_mobile: cleanedSecondaryMobile,
        primary_email: cleanedEmail,
        needs_contact_enrichment: !cleanedPrimaryMobile && !cleanedEmail,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!insRes.ok) {
      const errText = await insRes.text();
      return noStoreJson(
        { ok: false, message: `Failed to create customer: ${errText}` },
        { status: 502 }
      );
    }

    const createdRows = (await insRes.json()) as any[];
    const created = createdRows[0];
    return noStoreJson({
      ok: true,
      existing: false,
      id: created?.id,
      customerCode: created?.customer_code,
      customer: created,
    });
  } catch (err: any) {
    return noStoreJson(
      { ok: false, message: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
