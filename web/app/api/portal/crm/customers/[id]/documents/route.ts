import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  ADMIN_ONLY_ROLES,
  DIRECT_FINANCIAL_ROLES,
  getAdminHeaders,
  noStoreJson,
  resolveStaffCaller,
} from "@/lib/portal/trip-helpers";
import { dispatchCustomerOtp, verifyCustomerOtpInSupabase } from "@/lib/customer-auth/supabase-server";
import {
  decryptDocumentNumber,
  encryptDocumentNumber,
  maskDocumentNumber,
  signVaultStorageUrl,
} from "@/lib/portal/identity-vault";

export const runtime = "nodejs";

async function writeUnmaskAuditLog(params: {
  projectUrl: string;
  secretKey: string;
  actorId: string | null;
  entityId: string;
  eventType:
    | "pii_unmask_requested"
    | "pii_unmask_approved"
    | "pii_unmask_succeeded"
    | "pii_unmask_failed";
  eventData: Record<string, unknown>;
}) {
  if (!params.actorId) return;
  try {
    await fetch(`${params.projectUrl}/rest/v1/workspace_audit_log`, {
      method: "POST",
      headers: getAdminHeaders(params.secretKey),
      body: JSON.stringify({
        actor_id: params.actorId,
        entity_type: "customer_identity_document",
        entity_id: params.entityId,
        event_type: params.eventType,
        event_data: params.eventData,
      }),
      signal: AbortSignal.timeout(4000),
    });
  } catch (err) {
    console.error("[documents] workspace_audit_log write error:", err);
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (caller.authStatus !== 200 || !caller.email) {
    return noStoreJson(
      { ok: false, code: caller.authCode || "UNAUTHORIZED", message: "Unauthorized" },
      { status: caller.authStatus === 403 ? 403 : 401 }
    );
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_identity_documents?customer_id=eq.${encodeURIComponent(
      id
    )}&deleted_at=is.null&select=id,companion_id,doc_type,doc_label,masked_number,expiry_date,uploaded_by_role,created_at&order=created_at.desc`,
    { method: "GET", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(5000) }
  );
  const documents = res.ok ? await res.json() : [];
  return noStoreJson({ ok: true, documents });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const caller = await resolveStaffCaller(request);
  if (caller.authStatus !== 200 || !caller.email) {
    return noStoreJson(
      { ok: false, code: caller.authCode || "UNAUTHORIZED", message: "Unauthorized" },
      { status: caller.authStatus === 403 ? 403 : 401 }
    );
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { id } = await context.params;
  const body = (await request.json().catch(() => ({}))) as {
    action?: "upload" | "request_approval" | "approve" | "send_otp" | "verify_and_reveal";
    docType?: "passport" | "aadhaar" | "other";
    docLabel?: string;
    companionId?: string | null;
    documentNumber?: string;
    expiryDate?: string | null;
    documentId?: string;
    grantId?: string;
    reason?: string;
    otpCode?: string;
  };

  const headers = getAdminHeaders(config.secretKey);

  // RBAC Gate for all PII unmasking lifecycle actions
  if (
    body.action === "request_approval" ||
    body.action === "approve" ||
    body.action === "send_otp" ||
    body.action === "verify_and_reveal"
  ) {
    if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
      return noStoreJson(
        {
          ok: false,
          code: "FORBIDDEN",
          message: "Forbidden: PII document unmasking is restricted to Privilege User or above.",
        },
        { status: 403 }
      );
    }
  }

  if (body.action === "request_approval") {
    if (!body.documentId || !caller.userId) {
      return noStoreJson({ ok: false, message: "documentId is required." }, { status: 400 });
    }
    const insGrantRes = await fetch(`${config.projectUrl}/rest/v1/customer_document_unmask_grants`, {
      method: "POST",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({
        customer_id: id,
        document_id: body.documentId,
        requested_by_user_id: caller.userId,
        requested_by_email: caller.email,
        requested_by_role: caller.role,
        reason: (body.reason || "Operational verification").trim().slice(0, 300),
        status: "pending",
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!insGrantRes.ok) {
      return noStoreJson({ ok: false, message: "Failed to create unmask approval request." }, { status: 502 });
    }
    const grants = (await insGrantRes.json()) as Array<{ id: string }>;
    const grant = grants[0] ?? null;

    await writeUnmaskAuditLog({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      actorId: caller.userId,
      entityId: body.documentId,
      eventType: "pii_unmask_requested",
      eventData: {
        stage: "request_approval",
        customer_id: id,
        document_id: body.documentId,
        grant_id: grant?.id ?? null,
        caller_role: caller.role,
      },
    });

    return noStoreJson({ ok: true, grant });
  }

  if (body.action === "approve") {
    if (!ADMIN_ONLY_ROLES.has(caller.role)) {
      return noStoreJson(
        { ok: false, code: "FORBIDDEN", message: "Forbidden: Supervisor approval requires Administrator or Super Admin." },
        { status: 403 }
      );
    }
    if (!body.grantId) {
      return noStoreJson({ ok: false, message: "grantId is required." }, { status: 400 });
    }
    const gRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_document_unmask_grants?id=eq.${encodeURIComponent(
        body.grantId
      )}&customer_id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const grants = gRes.ok ? ((await gRes.json()) as Array<Record<string, unknown>>) : [];
    const grant = grants[0];
    if (!grant) {
      return noStoreJson({ ok: false, message: "Unmask grant not found." }, { status: 404 });
    }
    if (grant.status !== "pending") {
      return noStoreJson({ ok: false, message: `Grant cannot be approved from status: ${String(grant.status)}` }, { status: 409 });
    }
    if (grant.requested_by_user_id === caller.userId && caller.role !== "super_admin") {
      return noStoreJson(
        { ok: false, code: "FORBIDDEN", message: "Forbidden: Non-Super-Admin callers cannot self-approve unmask requests." },
        { status: 403 }
      );
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const patchRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_document_unmask_grants?id=eq.${encodeURIComponent(body.grantId)}`,
      {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({
          status: "approved",
          approved_by_user_id: caller.userId,
          approved_by_email: caller.email,
          approved_at: now.toISOString(),
          expires_at: expiresAt,
          updated_at: now.toISOString(),
        }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!patchRes.ok) {
      return noStoreJson({ ok: false, message: "Failed to approve grant." }, { status: 502 });
    }
    const updated = (await patchRes.json()) as Array<Record<string, unknown>>;

    await writeUnmaskAuditLog({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      actorId: caller.userId,
      entityId: String(grant.document_id),
      eventType: "pii_unmask_approved",
      eventData: {
        stage: "approve",
        customer_id: id,
        document_id: grant.document_id,
        grant_id: body.grantId,
        requested_by_user_id: grant.requested_by_user_id,
        expires_at: expiresAt,
      },
    });

    return noStoreJson({ ok: true, grant: updated[0] ?? null });
  }

  if (body.action === "send_otp") {
    if (!body.documentId || !body.grantId || !caller.userId) {
      return noStoreJson(
        { ok: false, message: "documentId and grantId are required to dispatch step-up OTP." },
        { status: 400 }
      );
    }

    const gRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_document_unmask_grants?id=eq.${encodeURIComponent(
        body.grantId
      )}&customer_id=eq.${encodeURIComponent(id)}&document_id=eq.${encodeURIComponent(
        body.documentId
      )}&select=*&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const grants = gRes.ok ? ((await gRes.json()) as Array<Record<string, unknown>>) : [];
    const grant = grants[0];
    const isExpired =
      !grant ||
      grant.status === "expired" ||
      (typeof grant.expires_at === "string" && new Date(grant.expires_at).getTime() <= Date.now());

    if (
      !grant ||
      grant.requested_by_user_id !== caller.userId ||
      grant.status !== "approved" ||
      Boolean(grant.revoked_at) ||
      isExpired
    ) {
      return noStoreJson(
        { ok: false, code: "FORBIDDEN", message: "An active, approved unmask grant is required before sending OTP." },
        { status: 403 }
      );
    }

    const sent = await dispatchCustomerOtp({
      channel: "email",
      target: caller.email,
      purpose: "login",
    });
    if (!sent.ok) {
      return noStoreJson({ ok: false, message: sent.message || "Failed to send staff step-up OTP." }, { status: 400 });
    }

    await writeUnmaskAuditLog({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      actorId: caller.userId,
      entityId: body.documentId,
      eventType: "pii_unmask_requested",
      eventData: {
        stage: "send_otp",
        customer_id: id,
        document_id: body.documentId,
        grant_id: body.grantId,
        caller_role: caller.role,
      },
    });

    return noStoreJson({ ok: true, message: `Step-up OTP sent to ${caller.email}.` });
  }

  if (body.action === "verify_and_reveal") {
    if (!body.documentId || !body.otpCode?.trim() || !body.grantId) {
      return noStoreJson(
        { ok: false, message: "documentId, grantId, and otpCode are required." },
        { status: 400 }
      );
    }

    // Verify approved, unexpired, unrevoked grant belonging to caller
    const gRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_document_unmask_grants?id=eq.${encodeURIComponent(
        body.grantId
      )}&customer_id=eq.${encodeURIComponent(id)}&document_id=eq.${encodeURIComponent(
        body.documentId
      )}&select=*&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const grants = gRes.ok ? ((await gRes.json()) as Array<Record<string, unknown>>) : [];
    const grant = grants[0];

    if (!grant || grant.requested_by_user_id !== caller.userId) {
      await writeUnmaskAuditLog({
        projectUrl: config.projectUrl,
        secretKey: config.secretKey,
        actorId: caller.userId,
        entityId: body.documentId,
        eventType: "pii_unmask_failed",
        eventData: { stage: "verify_and_reveal", reason: "grant_missing_or_mismatch", customer_id: id, grant_id: body.grantId },
      });
      return noStoreJson({ ok: false, code: "FORBIDDEN", message: "Valid approved unmask grant is required." }, { status: 403 });
    }

    if (grant.status === "revoked" || grant.revoked_at) {
      await writeUnmaskAuditLog({
        projectUrl: config.projectUrl,
        secretKey: config.secretKey,
        actorId: caller.userId,
        entityId: body.documentId,
        eventType: "pii_unmask_failed",
        eventData: { stage: "verify_and_reveal", reason: "grant_revoked", customer_id: id, grant_id: body.grantId },
      });
      return noStoreJson({ ok: false, code: "GRANT_REVOKED", message: "Unmask grant has been revoked." }, { status: 410 });
    }

    const isExpired =
      grant.status === "expired" ||
      (typeof grant.expires_at === "string" && new Date(grant.expires_at).getTime() <= Date.now());
    if (grant.status !== "approved" || isExpired) {
      await writeUnmaskAuditLog({
        projectUrl: config.projectUrl,
        secretKey: config.secretKey,
        actorId: caller.userId,
        entityId: body.documentId,
        eventType: "pii_unmask_failed",
        eventData: {
          stage: "verify_and_reveal",
          reason: isExpired ? "grant_expired" : `grant_status_${String(grant.status)}`,
          customer_id: id,
          grant_id: body.grantId,
        },
      });
      return noStoreJson(
        { ok: false, code: isExpired ? "GRANT_EXPIRED" : "FORBIDDEN", message: "Unmask grant is not active or has expired." },
        { status: isExpired ? 410 : 403 }
      );
    }

    const valid = await verifyCustomerOtpInSupabase({
      channel: "email",
      target: caller.email,
      purpose: "login",
      code: body.otpCode.trim(),
    });
    if (!valid) {
      await writeUnmaskAuditLog({
        projectUrl: config.projectUrl,
        secretKey: config.secretKey,
        actorId: caller.userId,
        entityId: body.documentId,
        eventType: "pii_unmask_failed",
        eventData: { stage: "verify_and_reveal", reason: "invalid_otp", customer_id: id, grant_id: body.grantId },
      });
      return noStoreJson({ ok: false, message: "Invalid or expired OTP." }, { status: 403 });
    }

    // Atomically consume the approved, unrevoked, unexpired grant BEFORE decrypting or minting signed URL
    const nowIso = new Date().toISOString();
    const consumeRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_document_unmask_grants?id=eq.${encodeURIComponent(
        body.grantId
      )}&customer_id=eq.${encodeURIComponent(id)}&document_id=eq.${encodeURIComponent(
        body.documentId
      )}&requested_by_user_id=eq.${encodeURIComponent(
        caller.userId || ""
      )}&status=eq.approved&revoked_at=is.null&expires_at=gt.${encodeURIComponent(nowIso)}`,
      {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({ status: "consumed", consumed_at: nowIso, updated_at: nowIso }),
        signal: AbortSignal.timeout(5000),
      }
    );
    const consumedRows = consumeRes.ok
      ? ((await consumeRes.json()) as Array<Record<string, unknown>>)
      : [];
    if (!consumedRows[0]) {
      await writeUnmaskAuditLog({
        projectUrl: config.projectUrl,
        secretKey: config.secretKey,
        actorId: caller.userId,
        entityId: body.documentId,
        eventType: "pii_unmask_failed",
        eventData: { stage: "verify_and_reveal", reason: "atomic_consume_failed", customer_id: id, grant_id: body.grantId },
      });
      return noStoreJson(
        { ok: false, code: "GRANT_UNAVAILABLE", message: "Unmask grant already consumed, revoked, or expired." },
        { status: 409 }
      );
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
      return noStoreJson({ ok: false, message: "Document not found." }, { status: 404 });
    }

    const fullNumber = decryptDocumentNumber(String(doc.encrypted_number || ""));
    const signedUrl = doc.storage_path
      ? await signVaultStorageUrl(config.projectUrl, config.secretKey, String(doc.storage_path), 60)
      : null;

    await writeUnmaskAuditLog({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      actorId: caller.userId,
      entityId: body.documentId,
      eventType: "pii_unmask_succeeded",
      eventData: {
        stage: "verify_and_reveal",
        customer_id: id,
        document_id: body.documentId,
        grant_id: body.grantId,
        ttl_seconds: 60,
      },
    });

    return noStoreJson({ ok: true, fullNumber, signedUrl, expiresInSeconds: 60 });
  }

  // Advisor fallback upload (WhatsApp/email received IDs)
  if (!body.documentNumber?.trim()) {
    return noStoreJson({ ok: false, message: "documentNumber is required." }, { status: 400 });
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
    return noStoreJson({ ok: false, message: "Failed to upload document." }, { status: 500 });
  }
  const created = await insRes.json();
  return noStoreJson({ ok: true, document: created[0] ?? null });
}
