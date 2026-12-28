import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders } from "@/lib/portal/trip-helpers";
import { dispatchRoleTargetedPushEvent } from "@/lib/portal/push-events";
import {
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
  lookupStaffCandidate,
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

  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_identifier_change_requests?customer_id=eq.${encodeURIComponent(session.customerId)}&status=eq.pending&select=id,field_type,requested_value,created_at&order=created_at.desc`,
    { method: "GET", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(4000) }
  ).catch(() => null);

  const requests = res?.ok ? await res.json().catch(() => []) : [];
  return NextResponse.json({ ok: true, pendingRequests: requests });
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

  const body = (await request.json().catch(() => ({}))) as {
    fieldType?: "email" | "mobile";
    requestedValue?: string;
    reason?: string;
  };
  const fieldType = body.fieldType === "email" ? "email" : body.fieldType === "mobile" ? "mobile" : null;
  const requestedValue = String(body.requestedValue || "").trim().slice(0, 120);
  const reason = String(body.reason || "").trim().slice(0, 300);

  if (!fieldType || !requestedValue) {
    return NextResponse.json(
      { ok: false, message: "Valid fieldType and requestedValue are required." },
      { status: 400 }
    );
  }
  if (fieldType === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(requestedValue)) {
    return NextResponse.json({ ok: false, message: "Please enter a valid email address." }, { status: 400 });
  }
  if (fieldType === "mobile" && requestedValue.replace(/\D/g, "").length < 8) {
    return NextResponse.json({ ok: false, message: "Please enter a valid mobile number." }, { status: 400 });
  }

  const profileData = await getCustomerWithPreferencesById(session.customerId);
  if (!profileData) {
    return NextResponse.json({ ok: false, message: "Customer profile not found" }, { status: 404 });
  }

  const currentValue =
    fieldType === "email" ? profileData.account.email : profileData.account.mobileE164 || "";

  if (
    fieldType === "email" &&
    requestedValue.toLowerCase() === currentValue.trim().toLowerCase()
  ) {
    return NextResponse.json(
      {
        ok: false,
        message: "The new email address must be different from your current registered email.",
      },
      { status: 400 }
    );
  }
  if (
    fieldType === "mobile" &&
    currentValue.trim() &&
    requestedValue.replace(/\D/g, "").slice(-10) ===
      currentValue.replace(/\D/g, "").slice(-10)
  ) {
    return NextResponse.json(
      {
        ok: false,
        message: "The new mobile number must be different from your current verified mobile number.",
      },
      { status: 400 }
    );
  }

  const headers = getAdminHeaders(config.secretKey);

  // Mutual exclusion: block requesting an email/mobile that belongs to an active staff member
  // Use neutral error messaging so staff accounts are never leaked.
  const staffMatch = await lookupStaffCandidate(requestedValue);
  if (staffMatch) {
    return NextResponse.json(
      { ok: false, message: "This email or mobile cannot be used. Please enter a different one." },
      { status: 400 }
    );
  }

  // Prevent duplicate pending change requests per (customer_id, field_type)
  const dupRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_identifier_change_requests?customer_id=eq.${encodeURIComponent(session.customerId)}&field_type=eq.${fieldType}&status=eq.pending&select=id&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(4000) }
  ).catch(() => null);
  const dupRows = dupRes?.ok ? ((await dupRes.json().catch(() => [])) as Array<{ id: string }>) : [];
  if (dupRows[0]?.id) {
    return NextResponse.json(
      { ok: false, message: `A ${fieldType} change request is already pending administrator review.` },
      { status: 409 }
    );
  }

  const insRes = await fetch(`${config.projectUrl}/rest/v1/customer_identifier_change_requests`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({
      customer_id: session.customerId,
      field_type: fieldType,
      current_value: currentValue,
      requested_value: requestedValue,
      reason: reason || null,
      status: "pending",
    }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);

  if (!insRes || !insRes.ok) {
    return NextResponse.json(
      { ok: false, message: "Unable to submit change request right now." },
      { status: 500 }
    );
  }

  void dispatchRoleTargetedPushEvent({
    roles: ["super_admin"],
    alertType: "identifier_change_request",
    entityId: session.customerId,
    priority: "standard",
    safeTitle: "Profile Change Request",
    safeBody: "Client identifier change request pending review — tap to open",
    route: "/(tabs)/tasks",
  });

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    const fromEmail = process.env.JOURNEY_LEAD_FROM_EMAIL?.trim() || "bookings@searchmyvacation.com";
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: ["bookings@searchmyvacation.com"],
        subject: `[SMV Profile Change Request] ${profileData.account.fullName} — ${fieldType.toUpperCase()}`,
        html: `
          <div style="font-family: sans-serif; color: #1F1A17;">
            <h2 style="color: #F36523;">Client Identifier Change Request</h2>
            <p><strong>Client:</strong> ${profileData.account.fullName} (${profileData.account.crmCustomerCode || profileData.account.email})</p>
            <p><strong>Field:</strong> ${fieldType}</p>
            <p><strong>Current Value:</strong> ${currentValue || "—"}</p>
            <p><strong>Requested Value:</strong> ${requestedValue}</p>
            <p><strong>Reason:</strong> ${reason || "—"}</p>
            <p><a href="https://www.searchmyvacation.com/portal/dashboard" style="color: #F36523; font-weight: bold;">Review in Staff Portal Task Inbox →</a></p>
          </div>
        `,
      }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    message: `Your ${fieldType} change request has been logged for administrator verification.`,
  });
}
