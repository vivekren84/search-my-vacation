import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders } from "@/lib/portal/trip-helpers";
import { dispatchRoleTargetedPushEvent } from "@/lib/portal/push-events";

export const runtime = "nodejs";

function cleanName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ");
}

function isValidCallbackName(name: string): boolean {
  return name.length >= 2 && name.length <= 80 && /^[A-Za-z][A-Za-z\s.'-]*$/.test(name);
}

function extractDigits(raw: string): string {
  return raw.replace(/\D/g, "");
}

function toE164IfMobile(raw: string, digits: string): string | null {
  if (digits.length === 10 && /^[6-9]\d{9}$/.test(digits)) {
    return `+91${digits}`;
  }
  if (digits.length === 12 && digits.startsWith("91") && /^[6-9]\d{9}$/.test(digits.slice(2))) {
    return `+${digits}`;
  }
  if (raw.trim().startsWith("+") && digits.length >= 8 && digits.length <= 15) {
    return `+${digits}`;
  }
  return null;
}

export async function POST(request: Request) {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Service temporarily unavailable." }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    name?: string;
    phone?: string;
    date?: string;
    time?: string;
    message?: string;
  };

  const name = cleanName(String(body.name || ""));
  const rawPhone = String(body.phone || "").trim();
  const digits = extractDigits(rawPhone);
  const preferredDate = String(body.date || "").trim().slice(0, 20);
  const preferredTime = String(body.time || "").trim().slice(0, 60);
  const message = String(body.message || "").trim().slice(0, 300);

  if (!isValidCallbackName(name)) {
    return NextResponse.json(
      { ok: false, message: "Please enter a valid full name (letters, spaces, ., ', -)." },
      { status: 400 }
    );
  }

  if (digits.length < 7 || digits.length > 15 || /^0+$/.test(digits)) {
    return NextResponse.json(
      { ok: false, message: "Please enter a valid mobile or landline phone number (7–15 digits)." },
      { status: 400 }
    );
  }

  const headers = getAdminHeaders(config.secretKey);
  const mobileE164 = toE164IfMobile(rawPhone, digits);
  const phoneKey = mobileE164 || digits;

  // Duplicate throttle: prevent repeated identical-phone submissions within 5 minutes
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  const recentRes = await fetch(
    `${config.projectUrl}/rest/v1/inbound_enquiries?source=eq.callback_request&mobile_e164=eq.${encodeURIComponent(phoneKey)}&created_at=gte.${encodeURIComponent(fiveMinAgo)}&select=id&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(4000) }
  ).catch(() => null);
  const recentRows = recentRes?.ok ? ((await recentRes.json().catch(() => [])) as Array<{ id: string }>) : [];
  if (recentRows[0]?.id) {
    return NextResponse.json({
      ok: true,
      enquiryId: recentRows[0].id,
      deduplicated: true,
      message: "We already received your callback request. An advisor will call you shortly.",
    });
  }

  // Reconcile or create workspace_customers when a valid mobile E.164 is provided
  let workspaceCustomerId: string | null = null;
  if (mobileE164) {
    const custLookup = await fetch(
      `${config.projectUrl}/rest/v1/workspace_customers?primary_mobile=eq.${encodeURIComponent(mobileE164)}&select=id&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(4000) }
    ).catch(() => null);
    const foundCust = custLookup?.ok ? ((await custLookup.json().catch(() => [])) as Array<{ id: string }>) : [];
    if (foundCust[0]?.id) {
      workspaceCustomerId = foundCust[0].id;
    } else {
      const custCreate = await fetch(`${config.projectUrl}/rest/v1/workspace_customers`, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({
          primary_name: name,
          primary_mobile: mobileE164,
          zoho_synced: false,
          needs_contact_enrichment: true,
          metadata: { source: "callback_request" },
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);
      const createdCust = custCreate?.ok ? ((await custCreate.json().catch(() => [])) as Array<{ id: string }>) : [];
      workspaceCustomerId = createdCust[0]?.id ?? null;
    }
  }

  // Insert into CRM-17-01 Unassigned Inbound Leads Queue (inbound_enquiries)
  const enqRes = await fetch(`${config.projectUrl}/rest/v1/inbound_enquiries`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({
      source: "callback_request",
      status: "Unassigned",
      workspace_customer_id: workspaceCustomerId,
      traveller_name: name,
      mobile_e164: phoneKey,
      destination_summary: preferredDate
        ? `Callback Request (${preferredDate}${preferredTime ? ` • ${preferredTime}` : ""})`
        : "Callback Request",
      payload: {
        rawPhone,
        preferredDate: preferredDate || null,
        preferredTime: preferredTime || null,
        message: message || null,
      },
    }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);

  if (!enqRes || !enqRes.ok) {
    return NextResponse.json(
      { ok: false, message: "Unable to record callback request right now. Please try again." },
      { status: 500 }
    );
  }
  const inserted = (await enqRes.json().catch(() => [])) as Array<{ id: string }>;
  const enquiryId = inserted[0]?.id || null;

  void dispatchRoleTargetedPushEvent({
    alertType: "new_callback",
    entityId: enquiryId || String(Date.now()),
    priority: "standard",
    safeTitle: "New Callback Request",
    safeBody: "New callback request received — tap to open Inbound Queue",
    route: "/(tabs)/tasks",
  });

  // Best-effort email alert to bookings@searchmyvacation.com (+ optional CALLBACK_ALERT_CC_EMAILS)
  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (resendApiKey) {
    const fromEmail = process.env.JOURNEY_LEAD_FROM_EMAIL?.trim() || "bookings@searchmyvacation.com";
    const ccEmails = (process.env.CALLBACK_ALERT_CC_EMAILS || "")
      .split(",")
      .map((s) => s.trim())
      .filter((s) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) && s.toLowerCase() !== "bookings@searchmyvacation.com");
    await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: ["bookings@searchmyvacation.com"],
        ...(ccEmails.length > 0 ? { cc: ccEmails } : {}),
        subject: `[SMV Callback Request] ${name} (${rawPhone})`,
        html: `
          <div style="font-family: sans-serif; color: #1F1A17;">
            <h2 style="color: #F36523;">New Callback Request</h2>
            <p><strong>Name:</strong> ${name}</p>
            <p><strong>Phone:</strong> ${rawPhone}</p>
            <p><strong>Preferred Date / Time:</strong> ${preferredDate || "Earliest"} ${preferredTime ? `(${preferredTime})` : ""}</p>
            <p><strong>Note:</strong> ${message || "—"}</p>
            <p><a href="https://www.searchmyvacation.com/portal/dashboard" style="color: #F36523; font-weight: bold;">Open Staff Portal &amp; Inbound Leads Queue →</a></p>
          </div>
        `,
      }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => {});
  }

  return NextResponse.json({
    ok: true,
    enquiryId,
    message: "Callback request received! Our travel concierge will reach out shortly.",
  });
}
