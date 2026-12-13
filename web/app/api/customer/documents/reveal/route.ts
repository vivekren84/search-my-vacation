import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  dispatchCustomerOtp,
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
  verifyCustomerOtpInSupabase,
} from "@/lib/customer-auth/supabase-server";
import { decryptDocumentNumber, signVaultStorageUrl } from "@/lib/portal/identity-vault";

export const runtime = "nodejs";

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

  const body = (await request.json().catch(() => ({}))) as {
    action?: "send_otp" | "verify_and_reveal";
    channel?: "email" | "sms";
    documentId?: string;
    otpCode?: string;
  };

  const channel: "email" | "sms" = body.channel === "sms" && profile.account.mobileE164 ? "sms" : "email";
  const target = channel === "sms" ? profile.account.mobileE164! : profile.account.email;

  if (body.action === "send_otp") {
    const sent = await dispatchCustomerOtp({
      channel,
      target,
      purpose: "login",
    });
    if (!sent.ok) {
      return NextResponse.json({ ok: false, message: sent.message || "Failed to send OTP" }, { status: 400 });
    }
    return NextResponse.json({
      ok: true,
      channel,
      message: `Step-up verification code sent to your ${channel === "sms" ? "mobile" : "email"}.`,
    });
  }

  if (body.action === "verify_and_reveal") {
    if (!body.documentId || !body.otpCode?.trim()) {
      return NextResponse.json({ ok: false, message: "documentId and otpCode are required." }, { status: 400 });
    }

    const valid = await verifyCustomerOtpInSupabase({
      channel,
      target,
      purpose: "login",
      code: body.otpCode.trim(),
    });
    if (!valid) {
      return NextResponse.json({ ok: false, message: "Invalid or expired OTP." }, { status: 403 });
    }

    const headers = {
      apikey: config.secretKey,
      Authorization: `Bearer ${config.secretKey}`,
      "Content-Type": "application/json",
    };

    const docRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_identity_documents?id=eq.${encodeURIComponent(
        body.documentId
      )}&deleted_at=is.null&select=id,customer_id,encrypted_number,storage_path,workspace_customers!inner(auth_user_id)&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const docs = docRes.ok ? ((await docRes.json()) as Array<Record<string, unknown>>) : [];
    const doc = docs[0];
    const cust = doc?.workspace_customers as { auth_user_id?: string | null } | null;
    if (!doc || cust?.auth_user_id !== session.customerId) {
      return NextResponse.json({ ok: false, message: "Document not found." }, { status: 404 });
    }

    const fullNumber = decryptDocumentNumber(String(doc.encrypted_number || ""));
    const signedUrl = doc.storage_path
      ? await signVaultStorageUrl(config.projectUrl, config.secretKey, String(doc.storage_path), 60)
      : null;

    // Log immutable audit record (US-017 / R1.6.2)
    await fetch(`${config.projectUrl}/rest/v1/customer_profile_audit_log`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        customer_id: session.customerId,
        action: "DOCUMENT_VAULT_REVEAL",
        actor_type: "client",
        details: { document_id: body.documentId, channel },
      }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});

    return NextResponse.json({
      ok: true,
      fullNumber,
      signedUrl,
      expiresInSeconds: 60,
    });
  }

  return NextResponse.json({ ok: false, message: "Unsupported action" }, { status: 400 });
}
