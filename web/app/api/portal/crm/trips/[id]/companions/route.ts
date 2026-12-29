import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, hasProhibitedBrandTerm, requireStaffCaller, requireTripOwnershipForDeskUser } from "@/lib/portal/trip-helpers";
import { validateHouseholdMemberInput } from "@/lib/validations/household";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await context.params;
    const body = await request.json();
    if (hasProhibitedBrandTerm(body)) {
      return NextResponse.json({ ok: false, message: "Brand Tone Guardrail: Prohibited terminology detected." }, { status: 400 });
    }

    const {
      companionId,
      customerId,
      fullName,
      relationship = "spouse",
      dob,
      notes,
      mobile,
      email,
      passportNumber,
      passportExpiryDate,
      isLeadTraveller = false,
      dietaryNotes,
      mobilityNotes,
    } = body;

    const config = getSupabaseAdminConfig();
    if (!config) {
      return NextResponse.json({ ok: false, message: "Database configuration missing." }, { status: 500 });
    }
    const ownershipBlock = await requireTripOwnershipForDeskUser({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: id,
      caller: auth.caller,
    });
    if (ownershipBlock) return ownershipBlock;

    const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });

    let resolvedCompanionId = companionId;

    if (!resolvedCompanionId) {
      if (!customerId || !fullName || !String(fullName).trim()) {
        return NextResponse.json(
          { ok: false, message: "customerId and fullName are required to create a companion." },
          { status: 400 }
        );
      }

      const [custRes, compRes] = await Promise.all([
        fetch(
          `${config.projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(customerId)}&select=primary_name,dob&limit=1`,
          { headers, signal: AbortSignal.timeout(4000) }
        ),
        fetch(
          `${config.projectUrl}/rest/v1/workspace_client_companions?client_id=eq.${encodeURIComponent(customerId)}&is_active=eq.true&select=id,full_name,relationship,dob,passport_number,is_active`,
          { headers, signal: AbortSignal.timeout(4000) }
        ),
      ]);
      const custRows = custRes.ok ? ((await custRes.json()) as Array<{ primary_name?: string; dob?: string | null }>) : [];
      const compRows = compRes.ok ? ((await compRes.json()) as Array<Record<string, any>>) : [];

      const validation = validateHouseholdMemberInput({
        fullName: String(fullName),
        relationship: String(relationship || "extended_companion"),
        dob,
        mobile,
        email,
        passportNumber,
        primaryName: custRows[0]?.primary_name || null,
        primaryDob: custRows[0]?.dob || null,
        existingMembers: compRows.map((c) => ({
          id: String(c.id),
          fullName: String(c.full_name),
          relationship: String(c.relationship),
          dob: c.dob || null,
          passportNumber: c.passport_number || null,
          isActive: c.is_active !== false,
        })),
      });

      if (!validation.ok) {
        return NextResponse.json({ ok: false, message: validation.message }, { status: validation.status });
      }

      const createCompRes = await fetch(`${config.projectUrl}/rest/v1/workspace_client_companions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          client_id: customerId,
          full_name: validation.sanitizedName,
          relationship: validation.relationshipKey,
          dob: validation.dob,
          mobile_e164: validation.mobileE164,
          email: validation.email,
          dietary_override: dietaryNotes?.trim() || null,
          mobility_notes: mobilityNotes?.trim() || null,
          passport_number: validation.passportNumber,
          passport_expiry_date: passportExpiryDate?.trim() || null,
          is_active: true,
          notes: notes?.trim() || null,
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!createCompRes.ok) {
        const errText = await createCompRes.text();
        if (createCompRes.status === 409 || errText.includes("23505")) {
          return NextResponse.json(
            { ok: false, message: "Duplicate spouse, name, or passport in this household." },
            { status: 409 }
          );
        }
        return NextResponse.json({ ok: false, message: `Failed to create companion: ${errText}` }, { status: 502 });
      }
      const [createdComp] = await createCompRes.json();
      resolvedCompanionId = createdComp.id;
    }

    const linkRes = await fetch(`${config.projectUrl}/rest/v1/workspace_trip_companions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        trip_id: id,
        companion_id: resolvedCompanionId,
        is_lead_traveller: Boolean(isLeadTraveller),
        dietary_notes: dietaryNotes?.trim() || null,
        mobility_notes: mobilityNotes?.trim() || null,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!linkRes.ok) {
      const errText = await linkRes.text();
      return NextResponse.json({ ok: false, message: `Failed to link co-traveller: ${errText}` }, { status: 502 });
    }

    const [linked] = await linkRes.json();
    return NextResponse.json({ ok: true, linked, message: "Co-traveller linked to journey." });
  } catch (err: any) {
    return NextResponse.json({ ok: false, message: err.message || "Failed to link co-traveller." }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const linkId = searchParams.get("linkId");
    if (!linkId) {
      return NextResponse.json({ ok: false, message: "linkId is required." }, { status: 400 });
    }
    const config = getSupabaseAdminConfig();
    if (!config) {
      return NextResponse.json({ ok: false, message: "Database configuration missing." }, { status: 500 });
    }
    const ownershipBlock = await requireTripOwnershipForDeskUser({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: id,
      caller: auth.caller,
    });
    if (ownershipBlock) return ownershipBlock;

    await fetch(
      `${config.projectUrl}/rest/v1/workspace_trip_companions?id=eq.${encodeURIComponent(linkId)}&trip_id=eq.${encodeURIComponent(id)}`,
      { method: "DELETE", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
    );
    return NextResponse.json({ ok: true, message: "Co-traveller removed from journey." });
  } catch (err: any) {
    return NextResponse.json({ ok: false, message: err.message || "Failed to remove co-traveller." }, { status: 500 });
  }
}
