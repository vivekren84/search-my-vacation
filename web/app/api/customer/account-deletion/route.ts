import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders } from "@/lib/portal/trip-helpers";
import { dispatchRoleTargetedPushEvent } from "@/lib/portal/push-events";
import {
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";

export const runtime = "nodejs";

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(session.customerId)}&select=account_deletion_status,account_deletion_requested_at&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(4000) }
  ).catch(() => null);
  const rows = res?.ok ? ((await res.json().catch(() => [])) as Array<Record<string, unknown>>) : [];
  return NextResponse.json({
    ok: true,
    accountDeletionStatus: (rows[0]?.account_deletion_status as string) || "none",
    accountDeletionRequestedAt: (rows[0]?.account_deletion_requested_at as string) || null,
  });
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

  const body = (await request.json().catch(() => ({}))) as { action?: "request" | "revoke"; reason?: string };
  const action = body.action === "revoke" ? "revoke" : "request";
  const reason = String(body.reason || "").trim().slice(0, 300);

  const profileData = await getCustomerWithPreferencesById(session.customerId);
  if (!profileData) {
    return NextResponse.json({ ok: false, message: "Customer profile not found" }, { status: 404 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const acctRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(session.customerId)}&select=id,email,full_name,account_deletion_status&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(4000) }
  ).catch(() => null);
  const acctRows = acctRes?.ok ? ((await acctRes.json().catch(() => [])) as Array<Record<string, unknown>>) : [];
  const currentStatus = String(acctRows[0]?.account_deletion_status || "none");

  if (action === "request" && currentStatus === "pending") {
    return NextResponse.json(
      {
        ok: false,
        accountDeletionStatus: "pending",
        message: "An account closure & data deletion request is already pending 7-business-day admin review.",
      },
      { status: 409 }
    );
  }

  const nowIso = new Date().toISOString();
  const nextStatus = action === "request" ? "pending" : "revoked";

  const patchRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(session.customerId)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        account_deletion_status: nextStatus,
        account_deletion_requested_at: action === "request" ? nowIso : null,
        updated_at: nowIso,
      }),
      signal: AbortSignal.timeout(4000),
    }
  ).catch(() => null);

  if (!patchRes || !patchRes.ok) {
    return NextResponse.json(
      { ok: false, message: "Unable to update account closure request right now." },
      { status: 500 }
    );
  }

  // Best-effort audit event + email notification to bookings@searchmyvacation.com
  if (action === "request") {
    void dispatchRoleTargetedPushEvent({
      roles: ["super_admin"],
      alertType: "account_closure_request",
      entityId: session.customerId,
      priority: "standard",
      safeTitle: "Privacy Governance Request",
      safeBody: "Account closure request pending Super Admin review — tap to open",
      route: "/(tabs)/tasks",
    });
    const resendApiKey = process.env.RESEND_API_KEY?.trim();
    if (resendApiKey) {
      const fromEmail = process.env.JOURNEY_LEAD_FROM_EMAIL?.trim() || "bookings@searchmyvacation.com";
      const custName = profileData.account.fullName || "Traveller";
      const custEmail = profileData.account.email || "";
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: ["bookings@searchmyvacation.com"],
          subject: `[SMV Super Admin] Account Closure & Data Deletion Request — ${custName}`,
          html: `
            <div style="font-family: sans-serif; color: #1F1A17;">
              <h2 style="color: #F36523;">Account Closure &amp; Data Deletion Requested</h2>
              <p><strong>Client:</strong> ${custName} (${custEmail})</p>
              <p><strong>Requested At:</strong> ${nowIso}</p>
              <p><strong>Reason:</strong> ${reason || "Client-initiated privacy request via /my-journeys"}</p>
              <p><strong>SLA:</strong> Review active trips, SO/INV financial records &amp; GST statutory retention within 7 business days.</p>
              <p><a href="https://www.searchmyvacation.com/portal/dashboard" style="color: #F36523; font-weight: bold;">Open Super Admin Task Inbox →</a></p>
            </div>
          `,
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => {});
    }
  }

  return NextResponse.json({
    ok: true,
    accountDeletionStatus: nextStatus,
    accountDeletionRequestedAt: action === "request" ? nowIso : null,
    message:
      action === "request"
        ? "Account closure & data deletion request submitted. An SMV administrator will review and action this within 7 business days."
        : "Your account closure & data deletion request has been revoked.",
  });
}
