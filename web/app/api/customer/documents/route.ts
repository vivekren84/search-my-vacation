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
    )}&deleted_at=is.null&select=id,companion_id,doc_type,doc_label,masked_number,expiry_date,uploaded_by_role,created_at,workspace_client_companions(full_name)&order=created_at.desc`,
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
    docType?: "passport" | "aadhaar" | "other";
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

  const insRes = await fetch(`${config.projectUrl}/rest/v1/customer_identity_documents`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      customer_id: custId,
      companion_id: body.companionId || null,
      doc_type: docType,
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

  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_identity_documents?id=eq.${encodeURIComponent(docId)}&customer_id=eq.${encodeURIComponent(custId)}`,
    {
      method: "PATCH",
      headers: {
        apikey: config.secretKey,
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ deleted_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(5000),
    }
  );
  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to delete document" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
