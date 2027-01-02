import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { normalizeDestinationServer } from "@/lib/portal/destination-normalize";
import { DIRECT_FINANCIAL_ROLES, noStoreJson, requireStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * GET /api/portal/crm/vendors
 * Returns vendor directory list with optional search and category filters.
 * Accessible to ALL staff (super_admin, administrator, privilege_user, desk_user).
 */
export async function GET(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get("category")?.trim().toLowerCase();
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

    let url = `${projectUrl}/rest/v1/workspace_vendors?select=id,vendor_code,name,vendor_name,category,destination,region,gst_number,poc_name,poc_mobile,email,contacts,zoho_contact_id,created_at,updated_at&order=name.asc`;
    if (category && category !== "all") {
      url += `&category=eq.${encodeURIComponent(category)}`;
    }

    const res = await fetch(url, { headers, signal: AbortSignal.timeout(6000) });

    if (!res.ok) {
      const errText = await res.text();
      return noStoreJson(
        { ok: false, message: `Failed to query vendors: ${errText}` },
        { status: 502 }
      );
    }

    const vendors: any[] = await res.json();

    const filtered = query
      ? vendors.filter((v) => {
          return (
            (v.name && v.name.toLowerCase().includes(query)) ||
            (v.vendor_code && v.vendor_code.toLowerCase().includes(query)) ||
            (v.destination && v.destination.toLowerCase().includes(query)) ||
            (v.gst_number && v.gst_number.toLowerCase().includes(query)) ||
            (v.region && v.region.toLowerCase().includes(query)) ||
            (v.poc_name && v.poc_name.toLowerCase().includes(query)) ||
            (v.poc_mobile && v.poc_mobile.includes(query)) ||
            (v.email && v.email.toLowerCase().includes(query))
          );
        })
      : vendors;

    return noStoreJson({
      ok: true,
      vendors: filtered,
      count: filtered.length,
      totalCount: vendors.length,
    });
  } catch (err: any) {
    return noStoreJson(
      { ok: false, message: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/portal/crm/vendors
 * Creates a new vendor record in public.workspace_vendors.
 * RBAC: Restricted to super_admin, administrator, privilege_user. (Blocked for desk_user).
 */
export async function POST(request: Request) {
  const auth = await requireStaffCaller(request, DIRECT_FINANCIAL_ROLES);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();

    const {
      name,
      category,
      destination,
      region,
      star_rating,
      poc_name,
      poc_mobile,
      office_phone,
      email,
      website,
      address,
      rate_card_link,
      b2b_rates,
      comments,
      contacts,
      gst_number,
      gst_treatment,
    } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return noStoreJson(
        { ok: false, message: "Vendor name is required." },
        { status: 400 }
      );
    }

    const validCategories = ["property", "cab", "dmc", "agency", "activity", "other"];
    const normalizedCategory = category?.toLowerCase().trim() || "property";
    if (!validCategories.includes(normalizedCategory)) {
      return noStoreJson(
        { ok: false, message: `Invalid category. Must be one of: ${validCategories.join(", ")}` },
        { status: 400 }
      );
    }

    // Brand tone check: ZERO occurrences of forbidden term
    const payloadStr = JSON.stringify(body).toLowerCase();
    if (/\b(luxury|atelier|bespoke)\b/.test(payloadStr)) {
      return noStoreJson(
        {
          ok: false,
          message:
            "Brand Tone Guardrail: Prohibited terminology detected. Use terms like premier, artisanal, curated, or high-touch.",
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

    const normalizedVendorDest = destination?.trim()
      ? await normalizeDestinationServer(destination, projectUrl, secretKey, {
          allowTitleCaseUnlisted: true,
        })
      : null;

    const vendorPayload = {
      name: name.trim(),
      category: normalizedCategory,
      destination: normalizedVendorDest,
      region: region?.trim() || null,
      star_rating: star_rating?.trim() || null,
      poc_name: poc_name?.trim() || null,
      poc_mobile: poc_mobile?.trim() || null,
      office_phone: office_phone?.trim() || null,
      email: email?.trim() || null,
      website: website?.trim() || null,
      address: address?.trim() || null,
      rate_card_link: rate_card_link?.trim() || null,
      b2b_rates: b2b_rates?.trim() || null,
      comments: comments?.trim() || null,
      contacts: Array.isArray(contacts) ? contacts.slice(0, 5) : [],
      gst_number: gst_number?.trim()?.toUpperCase() || null,
      gst_treatment: gst_treatment?.trim() || null,
      is_active: true,
    };

    const res = await fetch(`${projectUrl}/rest/v1/workspace_vendors`, {
      method: "POST",
      headers,
      body: JSON.stringify(vendorPayload),
    });

    if (!res.ok) {
      const errText = await res.text();
      return noStoreJson(
        { ok: false, message: `Failed to create vendor: ${errText}` },
        { status: 502 }
      );
    }

    const [created] = await res.json();
    return noStoreJson({
      ok: true,
      message: `Vendor ${created.name} (${created.vendor_code}) created successfully.`,
      vendor: created,
    });
  } catch (err: any) {
    return noStoreJson(
      { ok: false, message: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/portal/crm/vendors
 * Updates an existing vendor record.
 * RBAC: Restricted to super_admin, administrator, privilege_user. (Blocked for desk_user).
 */
export async function PATCH(request: Request) {
  const auth = await requireStaffCaller(request, DIRECT_FINANCIAL_ROLES);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();

    const { id, ...updates } = body;
    if (!id) {
      return noStoreJson(
        { ok: false, message: "Vendor ID is required for updates." },
        { status: 400 }
      );
    }

    // Brand tone check: ZERO occurrences of forbidden term
    const payloadStr = JSON.stringify(updates).toLowerCase();
    if (/\b(luxury|atelier|bespoke)\b/.test(payloadStr)) {
      return noStoreJson(
        {
          ok: false,
          message:
            "Brand Tone Guardrail: Prohibited terminology detected. Use terms like premier, artisanal, curated, or high-touch.",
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

    delete updates.callerRole;
    delete updates.callerEmail;
    if (typeof updates.destination === "string" && updates.destination.trim()) {
      updates.destination = await normalizeDestinationServer(
        updates.destination,
        projectUrl,
        secretKey,
        { allowTitleCaseUnlisted: true }
      );
    }
    updates.updated_at = new Date().toISOString();

    const res = await fetch(`${projectUrl}/rest/v1/workspace_vendors?id=eq.${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify(updates),
    });

    if (!res.ok) {
      const errText = await res.text();
      return noStoreJson(
        { ok: false, message: `Failed to update vendor: ${errText}` },
        { status: 502 }
      );
    }

    const updated = await res.json();
    return noStoreJson({
      ok: true,
      message: "Vendor record successfully updated.",
      vendor: updated[0] || null,
    });
  } catch (err: any) {
    return noStoreJson(
      { ok: false, message: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/portal/crm/vendors
 * Permanently deletes a vendor record.
 * RBAC: Restricted STRICTLY to super_admin (Vivek Renganathan) ONLY.
 */
export async function DELETE(request: Request) {
  const auth = await requireStaffCaller(request, ["super_admin"]);
  if (!auth.ok) return auth.response;

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return noStoreJson(
        { ok: false, message: "Vendor ID is required." },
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
    };

    const res = await fetch(`${projectUrl}/rest/v1/workspace_vendors?id=eq.${encodeURIComponent(id)}`, {
      method: "DELETE",
      headers,
    });

    if (!res.ok) {
      const errText = await res.text();
      return noStoreJson(
        { ok: false, message: `Failed to delete vendor: ${errText}` },
        { status: 502 }
      );
    }

    return noStoreJson({
      ok: true,
      message: "Vendor record permanently removed from vendor directory.",
    });
  } catch (err: any) {
    return noStoreJson(
      { ok: false, message: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}
