import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { dispatchCustomerOtp, verifyCustomerOtpInSupabase } from "@/lib/customer-auth/supabase-server";
import {
  decryptDocumentNumber,
  encryptDocumentNumber,
  maskDocumentNumber,
  signVaultStorageUrl,
} from "@/lib/portal/identity-vault";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_identity_documents?customer_id=eq.${encodeURIComponent(
      id
    )}&deleted_at=is.null&select=id,companion_id,doc_type,doc_label,masked_number,expiry_date,uploaded_by_role,created_at&order=created_at.desc`,
    { method: "GET", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  const documents = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, documents });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    action?: "upload" | "send_otp" | "verify_and_reveal";
    docType?: "passport" | "aadhaar" | "other";
    docLabel?: string;
    companionId?: string | null;
    documentNumber?: string;
    expiryDate?: string | null;
    documentId?: string;
    otpCode?: string;
  };

  const headers = getAdminHeaders(config.secretKey);

  if (body.action === "send_otp") {
    const sent = await dispatchCustomerOtp({
      channel: "email",
      target: caller.email,
      purpose: "login",
    });
    if (!sent.ok) {
      return NextResponse.json({ ok: false, message: sent.message || "Failed to send staff step-up OTP." }, { status: 400 });
    }
    return NextResponse.json({ ok: true, message: `Step-up OTP sent to ${caller.email}.` });
  }

  if (body.action === "verify_and_reveal") {
    if (!body.documentId || !body.otpCode?.trim()) {
      return NextResponse.json({ ok: false, message: "documentId and otpCode are required." }, { status: 400 });
    }
    const valid = await verifyCustomerOtpInSupabase({
      channel: "email",
      target: caller.email,
      purpose: "login",
      code: body.otpCode.trim(),
    });
    if (!valid) {
      return NextResponse.json({ ok: false, message: "Invalid or expired OTP." }, { status: 403 });
    }

    const docRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_identity_documents?id=eq.${encodeURIComponent(
        body.documentId
      )}&customer_id=eq.${encodeURIComponent(id)}&deleted_at=is.null&select=id,encrypted_number,storage_path&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const docs = docRes.ok ? ((await docRes.json()) as Array<Record<string, unknown>>) : [];
    const doc = docs[0];
    if (!doc) {
      return NextResponse.json({ ok: false, message: "Document not found." }, { status: 404 });
    }

    const fullNumber = decryptDocumentNumber(String(doc.encrypted_number || ""));
    const signedUrl = doc.storage_path
      ? await signVaultStorageUrl(config.projectUrl, config.secretKey, String(doc.storage_path), 60)
      : null;

    return NextResponse.json({ ok: true, fullNumber, signedUrl, expiresInSeconds: 60 });
  }

  // Advisor fallback upload (WhatsApp/email received IDs)
  if (!body.documentNumber?.trim()) {
    return NextResponse.json({ ok: false, message: "documentNumber is required." }, { status: 400 });
  }
  const docType = body.docType || "passport";
  const insRes = await fetch(`${config.projectUrl}/rest/v1/customer_identity_documents`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({
      customer_id: id,
      companion_id: body.companionId || null,
      doc_type: docType,
      doc_label: (body.docLabel || docType.toUpperCase()).trim(),
      masked_number: maskDocumentNumber(docType, body.documentNumber),
      encrypted_number: encryptDocumentNumber(body.documentNumber),
      storage_path: "",
      expiry_date: body.expiryDate || null,
      uploaded_by_role: "advisor",
      uploaded_by_user_id: caller.userId ?? null,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (!insRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to upload document." }, { status: 500 });
  }
  const created = await insRes.json();
  return NextResponse.json({ ok: true, document: created[0] ?? null });
}
