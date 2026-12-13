import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import type { FamilyAgeGroup, FamilyMemberRecord } from "@/lib/customer-journeys/types";
import {
  getRelationshipLabel,
  normalizeMobileE164,
  validateDobBounds,
  validateHouseholdMemberInput,
} from "@/lib/validations/household";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

function mapMemberRow(row: Record<string, unknown>): FamilyMemberRecord & {
  dob?: string | null;
  mobileE164?: string | null;
  email?: string | null;
  dietaryOverride?: string | null;
  mobilityNotes?: string | null;
  passportNumber?: string | null;
  passportExpiryDate?: string | null;
  isActive?: boolean;
} {
  return {
    id: String(row.id),
    customerId: String(row.customer_id),
    fullName: String(row.full_name),
    relation: String(row.relation ?? "Family"),
    ageGroup: (row.age_group as FamilyAgeGroup) || "Adult",
    isPrimarySelf: Boolean(row.is_primary_self),
    dietaryNotes: String(row.dietary_notes ?? ""),
    accessibilityNotes: String(row.accessibility_notes ?? ""),
    createdAt: String(row.created_at ?? ""),
    dob: row.dob ? String(row.dob) : null,
    mobileE164: row.mobile_e164 ? String(row.mobile_e164) : null,
    email: row.email ? String(row.email) : null,
    dietaryOverride: row.dietary_override ? String(row.dietary_override) : null,
    mobilityNotes: row.mobility_notes ? String(row.mobility_notes) : null,
    passportNumber: row.passport_number ? String(row.passport_number) : null,
    passportExpiryDate: row.passport_expiry_date ? String(row.passport_expiry_date) : null,
    isActive: row.is_active !== false,
  };
}

async function logClientSelfEditAudit(params: {
  projectUrl: string;
  secretKey: string;
  customerAccountId: string;
  summary: string;
  changedFields?: Record<string, unknown>;
}) {
  await fetch(`${params.projectUrl}/rest/v1/customer_profile_audit_log`, {
    method: "POST",
    headers: headers(params.secretKey),
    body: JSON.stringify({
      customer_account_id: params.customerAccountId,
      event_type: "CLIENT_PROFILE_UPDATED",
      actor: "Client Self-Service",
      changed_fields: params.changedFields || {},
      summary: params.summary,
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});
}

async function fetchAndEnsurePrimaryMember(
  projectUrl: string,
  secretKey: string,
  customerId: string,
  customerFullName: string
): Promise<FamilyMemberRecord[]> {
  const listRes = await fetch(
    `${projectUrl}/rest/v1/customer_family_members?customer_id=eq.${encodeURIComponent(
      customerId
    )}&is_active=eq.true&order=is_primary_self.desc,created_at.asc`,
    { method: "GET", headers: headers(secretKey), signal: AbortSignal.timeout(6000) }
  );
  const rows = listRes.ok ? ((await listRes.json()) as Record<string, unknown>[]) : [];
  const hasPrimary = rows.some((r) => Boolean(r.is_primary_self));

  if (!hasPrimary) {
    const insertRes = await fetch(`${projectUrl}/rest/v1/customer_family_members`, {
      method: "POST",
      headers: headers(secretKey, "return=representation"),
      body: JSON.stringify({
        customer_id: customerId,
        full_name: customerFullName || "Traveller",
        relation: "Self",
        age_group: "Adult",
        is_primary_self: true,
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (insertRes.ok) {
      const inserted = (await insertRes.json()) as Record<string, unknown>[];
      return [...inserted, ...rows].map(mapMemberRow);
    }
  }

  return rows.map(mapMemberRow);
}

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: true, members: [] });
  }

  const members = await fetchAndEnsurePrimaryMember(
    config.projectUrl,
    config.secretKey,
    session.customerId,
    session.fullName
  );
  return NextResponse.json({ ok: true, members });
}

export async function POST(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    fullName?: string;
    relation?: string;
    ageGroup?: FamilyAgeGroup;
    dob?: string | null;
    mobile?: string | null;
    email?: string | null;
    dietaryNotes?: string;
    accessibilityNotes?: string;
    dietaryOverride?: string;
    mobilityNotes?: string;
    passportNumber?: string | null;
    passportExpiryDate?: string | null;
  };

  const existingMembers = await fetchAndEnsurePrimaryMember(
    config.projectUrl,
    config.secretKey,
    session.customerId,
    session.fullName
  );

  // Fetch primary client DOB & mobile for relationship-age & contact sharing checks
  const accRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(session.customerId)}&select=full_name,dob,mobile_e164&limit=1`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(4000) }
  );
  const accRows = accRes.ok ? ((await accRes.json()) as Array<{ full_name?: string; dob?: string | null; mobile_e164?: string | null }>) : [];
  const primaryAcc = accRows[0];

  const validation = validateHouseholdMemberInput({
    fullName: body.fullName || "",
    relationship: body.relation || "extended_companion",
    ageGroup: body.ageGroup || "Adult",
    dob: body.dob,
    mobile: body.mobile,
    email: body.email,
    passportNumber: body.passportNumber,
    primaryName: primaryAcc?.full_name || session.fullName,
    primaryDob: primaryAcc?.dob || null,
    existingMembers: existingMembers.map((m) => ({
      id: m.id,
      fullName: m.fullName,
      relationship: m.relation,
      dob: (m as any).dob || null,
      passportNumber: (m as any).passportNumber || null,
      isActive: (m as any).isActive !== false,
      isPrimarySelf: m.isPrimarySelf,
    })),
  });

  if (!validation.ok) {
    return NextResponse.json({ ok: false, message: validation.message }, { status: validation.status });
  }

  // R162-03: Allow sharing own household primary mobile, but block hijacking another household's primary mobile
  if (validation.mobileE164) {
    const ownMob = normalizeMobileE164(primaryAcc?.mobile_e164);
    if (!ownMob || validation.mobileE164 !== ownMob) {
      const mobDigits = validation.mobileE164.replace(/\D/g, "").slice(-10);
      if (mobDigits.length >= 7) {
        const dupCustRes = await fetch(
          `${config.projectUrl}/rest/v1/workspace_customers?primary_mobile=ilike.*${mobDigits}&select=id,primary_name&limit=1`,
          { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(4000) }
        );
        if (dupCustRes.ok) {
          const dupRows = (await dupCustRes.json()) as Array<{ id: string }>;
          if (dupRows.length > 0) {
            return NextResponse.json(
              {
                ok: false,
                message: "This mobile number is already registered to another primary account holder.",
              },
              { status: 409 }
            );
          }
        }
      }
    }
  }

  const expiryCheck = validateDobBounds(body.passportExpiryDate ? "2000-01-01" : null);
  void expiryCheck;

  const insertRes = await fetch(`${config.projectUrl}/rest/v1/customer_family_members`, {
    method: "POST",
    headers: headers(config.secretKey, "return=representation"),
    body: JSON.stringify({
      customer_id: session.customerId,
      full_name: validation.sanitizedName,
      relation: getRelationshipLabel(validation.relationshipKey),
      age_group:
        body.ageGroup === "Child" || body.ageGroup === "Infant" || body.ageGroup === "Senior"
          ? body.ageGroup
          : "Adult",
      is_primary_self: false,
      is_active: true,
      dob: validation.dob,
      mobile_e164: validation.mobileE164,
      email: validation.email,
      dietary_notes: (body.dietaryNotes || "").trim(),
      accessibility_notes: (body.accessibilityNotes || "").trim(),
      dietary_override: (body.dietaryOverride || body.dietaryNotes || "").trim() || null,
      mobility_notes: (body.mobilityNotes || body.accessibilityNotes || "").trim() || null,
      passport_number: validation.passportNumber,
      passport_expiry_date: body.passportExpiryDate?.trim() || null,
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (!insertRes.ok) {
    const errText = await insertRes.text();
    if (insertRes.status === 409 || errText.includes("23505")) {
      return NextResponse.json(
        { ok: false, message: "Duplicate spouse, name, or passport in this household." },
        { status: 409 }
      );
    }
    return NextResponse.json({ ok: false, message: "Unable to add family member." }, { status: 500 });
  }
  const inserted = (await insertRes.json()) as Record<string, unknown>[];
  await logClientSelfEditAudit({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    customerAccountId: session.customerId,
    summary: `Added family member ${validation.sanitizedName} (${getRelationshipLabel(validation.relationshipKey)})`,
    changedFields: { action: "add_family_member", fullName: validation.sanitizedName, relation: validation.relationshipKey },
  });
  return NextResponse.json({
    ok: true,
    member: mapMemberRow(inserted[0]),
    warnings: validation.softWarnings,
  });
}

export async function DELETE(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ ok: false, message: "Missing member id" }, { status: 400 });
  }

  // R162-05: Soft-deactivate instead of destructive hard deletion (protects primary Self row & manifests)
  await fetch(
    `${config.projectUrl}/rest/v1/customer_family_members?id=eq.${encodeURIComponent(
      id
    )}&customer_id=eq.${encodeURIComponent(session.customerId)}&is_primary_self=eq.false`,
    {
      method: "PATCH",
      headers: headers(config.secretKey),
      body: JSON.stringify({ is_active: false, deactivated_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(6000),
    }
  );

  await logClientSelfEditAudit({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    customerAccountId: session.customerId,
    summary: `Removed family member (${id}) from active household`,
    changedFields: { action: "soft_remove_family_member", memberId: id },
  });

  return NextResponse.json({ ok: true });
}
