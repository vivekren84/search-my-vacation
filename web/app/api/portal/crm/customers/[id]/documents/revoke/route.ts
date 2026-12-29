import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  ADMIN_ONLY_ROLES,
  getAdminHeaders,
  noStoreJson,
  resolveStaffCaller,
} from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * POST /api/portal/crm/customers/[id]/documents/revoke
 * Revokes an active or pending document unmask grant immediately.
 * Restricted to administrator / super_admin (or the original approver).
 */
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
    grantId?: string;
    reason?: string;
  };

  if (!body.grantId) {
    return noStoreJson({ ok: false, message: "grantId is required." }, { status: 400 });
  }

  const headers = getAdminHeaders(config.secretKey);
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

  const isOriginalApprover =
    Boolean(caller.userId) && grant.approved_by_user_id === caller.userId;
  if (!ADMIN_ONLY_ROLES.has(caller.role) && !isOriginalApprover) {
    return noStoreJson(
      {
        ok: false,
        code: "FORBIDDEN",
        message: "Forbidden: Only Administrator, Super Admin, or the original approver can revoke unmask grants.",
      },
      { status: 403 }
    );
  }

  const nowIso = new Date().toISOString();
  const reason = (body.reason || "admin_revoked").trim().slice(0, 200);
  const patchRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_document_unmask_grants?id=eq.${encodeURIComponent(body.grantId)}`,
    {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({
        status: "revoked",
        revoked_by_user_id: caller.userId,
        revoked_by_email: caller.email,
        revoked_at: nowIso,
        revoke_reason: reason,
        updated_at: nowIso,
      }),
      signal: AbortSignal.timeout(5000),
    }
  );

  if (!patchRes.ok) {
    return noStoreJson({ ok: false, message: "Failed to revoke unmask grant." }, { status: 502 });
  }
  const updated = (await patchRes.json()) as Array<Record<string, unknown>>;

  if (caller.userId) {
    await fetch(`${config.projectUrl}/rest/v1/workspace_audit_log`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        actor_id: caller.userId,
        entity_type: "customer_identity_document",
        entity_id: String(grant.document_id),
        event_type: "pii_unmask_grant_revoked",
        event_data: {
          stage: "revoke_grant",
          customer_id: id,
          document_id: grant.document_id,
          grant_id: body.grantId,
          revoke_reason: reason,
        },
      }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  }

  return noStoreJson({ ok: true, grant: updated[0] ?? null });
}
