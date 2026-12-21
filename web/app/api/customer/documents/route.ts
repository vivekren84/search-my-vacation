import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";
import { encryptDocumentNumber, maskDocumentNumber } from "@/lib/portal/identity-vault";

export const runtime = "nodejs";

async function resolveWorkspaceCustomerId(
  projectUrl: string,
  secretKey: string,
  accountId: string,
  mobileE164?: string | null,
  email?: string | null
): Promise<string | null> {
  const headers = {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
  };
  const filters: string[] = [`auth_user_id.eq.${encodeURIComponent(accountId)}`];
  const digits = mobileE164 ? mobileE164.replace(/\D/g, "").slice(-10) : "";
  if (digits.length >= 7) filters.push(`primary_mobile.ilike.*${digits}`);
  if (email) filters.push(`primary_email.ilike.${encodeURIComponent(email)}`);

  const res = await fetch(
    `${projectUrl}/rest/v1/workspace_customers?or=(${filters.join(",")})&select=id&order=created_at.asc&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ id: string }>;
  return rows[0]?.id ?? null;
}

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  const profile = await getCustomerWithPreferencesById(session.customerId);
  if (!config || !profile) {
    return NextResponse.json({ ok: true, documents: [] });
  }

  const custId = await resolveWorkspaceCustomerId(
    config.projectUrl,
    config.secretKey,
    session.customerId,
    profile.account.mobileE164,
    profile.account.email
  );
  if (!custId) {
    return NextResponse.json({ ok: true, documents: [] });
  }

  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
  };

  // Never select encrypted_number or raw storage_path in default GET (masked only!)
  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_identity_documents?customer_id=eq.${encodeURIComponent(
      custId
    )}&deleted_at=is.null&purged_at=is.null&select=id,companion_id,doc_type,doc_label,masked_number,expiry_date,storage_mode,auto_purge_after,parental_consent_verified,uploaded_by_role,created_at,workspace_client_companions(full_name)&order=created_at.desc`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  const documents = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, documents });
}

export async function POST(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  const profile = await getCustomerWithPreferencesById(session.customerId);
  if (!config || !profile) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const custId = await resolveWorkspaceCustomerId(
    config.projectUrl,
    config.secretKey,
    session.customerId,
    profile.account.mobileE164,
    profile.account.email
  );
  if (!custId) {
    return NextResponse.json({ ok: false, message: "Customer dossier not linked yet." }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    docType?: "passport" | "aadhaar" | "pan" | "other";
    documentScope?: "lead_payer_pan" | "traveler_passport" | "general";
    tripId?: string | null;
    storageMode?: "single_trip" | "profile_vault";
    parentalConsentVerified?: boolean;
    docLabel?: string;
    companionId?: string | null;
    documentNumber?: string;
    expiryDate?: string | null;
    fileBase64?: string;
    fileName?: string;
    mimeType?: string;
  };

  const docType = body.docType || "passport";
  if (!body.documentNumber?.trim()) {
    return NextResponse.json({ ok: false, message: "Document number is required." }, { status: 400 });
  }

  let storagePath = "";
  if (body.fileBase64 && body.fileName) {
    const cleanB64 = body.fileBase64.replace(/^data:[^;]+;base64,/, "");
    const buf = Buffer.from(cleanB64, "base64");
    const safeName = body.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    storagePath = `vault/${custId}/${Date.now()}_${safeName}`;
    await fetch(
      `${config.projectUrl}/storage/v1/object/trip-documents/${storagePath.split("/").map(encodeURIComponent).join("/")}`,
      {
        method: "POST",
        headers: {
          apikey: config.secretKey,
          Authorization: `Bearer ${config.secretKey}`,
          "Content-Type": body.mimeType || "application/octet-stream",
        },
        body: buf,
        signal: AbortSignal.timeout(8000),
      }
    ).catch(() => {});
  }

  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
    Prefer: "return=representation",
  };

  const documentScope =
    body.documentScope ||
    (docType === "pan" ? "lead_payer_pan" : docType === "passport" ? "traveler_passport" : "general");

  const storageMode = body.storageMode === "profile_vault" ? "profile_vault" : "single_trip";
  const autoPurgeAfter =
    storageMode === "single_trip"
      ? new Date(Date.now() + 90 * 86_400_000).toISOString()
      : null;

  const insRes = await fetch(`${config.projectUrl}/rest/v1/customer_identity_documents`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      customer_id: custId,
      companion_id: body.companionId || null,
      trip_id: body.tripId || null,
      doc_type: docType,
      document_scope: documentScope,
      storage_mode: storageMode,
      auto_purge_after: autoPurgeAfter,
      parental_consent_verified: Boolean(body.parentalConsentVerified),
      doc_label: (body.docLabel || docType.toUpperCase()).trim(),
      masked_number: maskDocumentNumber(docType, body.documentNumber),
      encrypted_number: encryptDocumentNumber(body.documentNumber),
      storage_path: storagePath,
      expiry_date: body.expiryDate || null,
      uploaded_by_role: "client",
      uploaded_by_user_id: session.customerId,
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!insRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to save document." }, { status: 500 });
  }
  const created = (await insRes.json()) as Array<Record<string, unknown>>;
  const row = created[0];

  // MH-03 Part C: Instant advisor intimation when client uploads Passport or PAN
  if (docType === "passport" || docType === "pan") {
    try {
      let targetTripId = body.tripId || null;
      let targetDealRef = "";
      if (!targetTripId) {
        const intlRes = await fetch(
          `${config.projectUrl}/rest/v1/workspace_trips?customer_id=eq.${encodeURIComponent(custId)}&trip_type=eq.International&deal_stage=in.(Proposal%20Sent,Booked/Won,In%20Travel)&select=id,deal_reference_id&order=created_at.desc&limit=1`,
          { method: "GET", headers, signal: AbortSignal.timeout(4000) }
        );
        if (intlRes.ok) {
          const intlRows = (await intlRes.json()) as Array<{ id: string; deal_reference_id?: string }>;
          targetTripId = intlRows[0]?.id ?? null;
          targetDealRef = intlRows[0]?.deal_reference_id ?? "";
        }
      }
      if (targetTripId) {
        if (docType === "pan") {
          await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(targetTripId)}`, {
            method: "PATCH",
            headers,
            body: JSON.stringify({ payer_pan_provided: true, updated_at: new Date().toISOString() }),
            signal: AbortSignal.timeout(4000),
          });
        }
        await fetch(`${config.projectUrl}/rest/v1/workspace_trip_events`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            trip_id: targetTripId,
            actor_name: profile.account.fullName || "Client",
            event_type: "client_intl_document_uploaded",
            new_state: { doc_type: docType, document_scope: documentScope },
            comment: `Client uploaded ${docType.toUpperCase()} (${(body.docLabel || docType).trim()})${targetDealRef ? ` for ${targetDealRef}` : ""}.`,
          }),
          signal: AbortSignal.timeout(4000),
        });
      }
      if (process.env.RESEND_API_KEY) {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: "Search My Vacation <bookings@searchmyvacation.com>",
            to: ["bookings@searchmyvacation.com"],
            subject: `[MH-03] Client ${docType.toUpperCase()} Uploaded — ${profile.account.fullName}`,
            text: `Client ${profile.account.fullName} (${profile.account.email || profile.account.mobileE164 || custId}) uploaded ${docType.toUpperCase()} (${documentScope})${targetDealRef ? ` for ${targetDealRef}` : ""}. Please review in CRM.`,
          }),
          signal: AbortSignal.timeout(4000),
        }).catch(() => {});
      }
    } catch {
      // Non-blocking alert
    }
  }
  return NextResponse.json({
    ok: true,
    document: row
      ? {
          id: row.id,
          doc_type: row.doc_type,
          doc_label: row.doc_label,
          masked_number: row.masked_number,
          expiry_date: row.expiry_date,
          created_at: row.created_at,
        }
      : null,
  });
}

export async function DELETE(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  const profile = await getCustomerWithPreferencesById(session.customerId);
  if (!config || !profile) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const docId = searchParams.get("id");
  if (!docId) {
    return NextResponse.json({ ok: false, message: "Document id is required" }, { status: 400 });
  }

  const custId = await resolveWorkspaceCustomerId(
    config.projectUrl,
    config.secretKey,
    session.customerId,
    profile.account.mobileE164,
    profile.account.email
  );
  if (!custId) {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }

  // MH-05: 1-click permanent delete removes Storage object, sets purged_at, and logs 1-year audit entry
  const lookupRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_identity_documents?id=eq.${encodeURIComponent(docId)}&customer_id=eq.${encodeURIComponent(custId)}&select=id,storage_path`,
    {
      method: "GET",
      headers: {
        apikey: config.secretKey,
        Authorization: `Bearer ${config.secretKey}`,
      },
      signal: AbortSignal.timeout(4000),
    }
  );
  const existingDocs = lookupRes.ok ? ((await lookupRes.json()) as Array<{ id: string; storage_path?: string }>) : [];
  const targetDoc = existingDocs[0];
  if (targetDoc?.storage_path) {
    await fetch(
      `${config.projectUrl}/storage/v1/object/trip-documents/${targetDoc.storage_path.split("/").map(encodeURIComponent).join("/")}`,
      {
        method: "DELETE",
        headers: {
          apikey: config.secretKey,
          Authorization: `Bearer ${config.secretKey}`,
        },
        signal: AbortSignal.timeout(5000),
      }
    ).catch(() => {});
  }

  const nowIso = new Date().toISOString();
  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_identity_documents?id=eq.${encodeURIComponent(docId)}&customer_id=eq.${encodeURIComponent(custId)}`,
    {
      method: "PATCH",
      headers: {
        apikey: config.secretKey,
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ deleted_at: nowIso, purged_at: nowIso }),
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to delete document" }, { status: 500 });
  }

  await fetch(`${config.projectUrl}/rest/v1/identity_access_audit_logs`, {
    method: "POST",
    headers: {
      apikey: config.secretKey,
      Authorization: `Bearer ${config.secretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      actor_id: session.customerId,
      actor_role: "client",
      document_id: docId,
      action: "delete",
      reason: "Client 1-click permanent vault deletion (DPDP MH-05)",
    }),
    signal: AbortSignal.timeout(4000),
  }).catch(() => {});

  return NextResponse.json({ ok: true });
}
