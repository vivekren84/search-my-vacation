import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { computeDsrSlaDaysRemaining } from "@/lib/portal/r172-passport-dpdp";

export const runtime = "nodejs";

const ADMIN_ROLES = new Set(["super_admin", "administrator"]);

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_ROLES.has(caller.role)) {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const [dsrRes, delRes] = await Promise.all([
    fetch(`${config.projectUrl}/rest/v1/dsr_requests?order=sla_due_at.asc&limit=100`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(5000),
    }),
    fetch(
      `${config.projectUrl}/rest/v1/customer_accounts?account_deletion_status=eq.pending&select=id,full_name,email,account_deletion_requested_at&order=account_deletion_requested_at.asc&limit=100`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
  ]);

  const dsrRows = dsrRes.ok ? ((await dsrRes.json()) as Array<Record<string, any>>) : [];
  const delRows = delRes.ok ? ((await delRes.json()) as Array<Record<string, any>>) : [];

  const dsrWithSla = dsrRows.map((r) => ({
    ...r,
    sla_days_remaining: computeDsrSlaDaysRemaining(r.sla_due_at),
  }));

  const accountDeletionsWithSla = delRows.map((r) => {
    const reqMs = r.account_deletion_requested_at ? Date.parse(r.account_deletion_requested_at) : Date.now();
    const slaDueIso = new Date(reqMs + 90 * 86_400_000).toISOString();
    return {
      ...r,
      sla_due_at: slaDueIso,
      sla_days_remaining: computeDsrSlaDaysRemaining(slaDueIso),
    };
  });

  return NextResponse.json({ ok: true, dsrRequests: dsrWithSla, accountDeletions: accountDeletionsWithSla });
}

/**
 * POST /api/portal/crm/dsr-purge
 * Idempotent purge for expired IDs and single_trip documents past auto_purge_after.
 * Preserves statutory GST invoices, payment receipts, and PAN tax records.
 */
export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_ROLES.has(caller.role)) {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);

  // Query documents eligible for purge (expired OR single_trip past auto_purge_after), excluding PAN tax records
  const eligibleRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_identity_documents?purged_at=is.null&doc_type=neq.pan&or=(expiry_date.lt.${todayIso},and(storage_mode.eq.single_trip,auto_purge_after.lt.${encodeURIComponent(nowIso)}))&select=id,storage_path,doc_type,storage_mode&limit=100`,
    { method: "GET", headers, signal: AbortSignal.timeout(6000) }
  );

  const eligible = eligibleRes.ok ? ((await eligibleRes.json()) as Array<{ id: string; storage_path?: string }>) : [];
  let purgedCount = 0;

  for (const doc of eligible) {
    if (doc.storage_path) {
      await fetch(
        `${config.projectUrl}/storage/v1/object/trip-documents/${doc.storage_path.split("/").map(encodeURIComponent).join("/")}`,
        {
          method: "DELETE",
          headers: { apikey: config.secretKey, Authorization: `Bearer ${config.secretKey}` },
          signal: AbortSignal.timeout(4000),
        }
      ).catch(() => {});
    }

    await fetch(`${config.projectUrl}/rest/v1/customer_identity_documents?id=eq.${encodeURIComponent(doc.id)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ purged_at: nowIso, deleted_at: nowIso }),
      signal: AbortSignal.timeout(4000),
    });

    await fetch(`${config.projectUrl}/rest/v1/identity_access_audit_logs`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        actor_id: caller.userId || null,
        actor_role: caller.role,
        document_id: doc.id,
        action: "purge",
        reason: "DPDP automated expired-ID / post-trip single_trip purge",
      }),
      signal: AbortSignal.timeout(4000),
    });

    purgedCount++;
  }

  return NextResponse.json({ ok: true, purgedCount });
}
