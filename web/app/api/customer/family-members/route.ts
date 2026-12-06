import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import type { FamilyAgeGroup, FamilyMemberRecord } from "@/lib/customer-journeys/types";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

function mapMemberRow(row: Record<string, unknown>): FamilyMemberRecord {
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
  };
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
    )}&order=is_primary_self.desc,created_at.asc`,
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
    dietaryNotes?: string;
    accessibilityNotes?: string;
  };

  if (!body.fullName || !body.fullName.trim()) {
    return NextResponse.json({ ok: false, message: "Member name is required." }, { status: 400 });
  }

  await fetchAndEnsurePrimaryMember(
    config.projectUrl,
    config.secretKey,
    session.customerId,
    session.fullName
  );

  const insertRes = await fetch(`${config.projectUrl}/rest/v1/customer_family_members`, {
    method: "POST",
    headers: headers(config.secretKey, "return=representation"),
    body: JSON.stringify({
      customer_id: session.customerId,
      full_name: body.fullName.trim(),
      relation: (body.relation || "Family").trim(),
      age_group: body.ageGroup === "Child" || body.ageGroup === "Senior" ? body.ageGroup : "Adult",
      is_primary_self: false,
      dietary_notes: (body.dietaryNotes || "").trim(),
      accessibility_notes: (body.accessibilityNotes || "").trim(),
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (!insertRes.ok) {
    return NextResponse.json({ ok: false, message: "Unable to add family member." }, { status: 500 });
  }
  const inserted = (await insertRes.json()) as Record<string, unknown>[];
  return NextResponse.json({ ok: true, member: mapMemberRow(inserted[0]) });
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

  // Protect primary Self member from deletion
  await fetch(
    `${config.projectUrl}/rest/v1/customer_family_members?id=eq.${encodeURIComponent(
      id
    )}&customer_id=eq.${encodeURIComponent(session.customerId)}&is_primary_self=eq.false`,
    { method: "DELETE", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );

  return NextResponse.json({ ok: true });
}
