import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function PATCH(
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
  if (!id) {
    return NextResponse.json({ ok: false, message: "Lead ID is required" }, { status: 400 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: "claim" | "unclaim" | "archive" | "convert";
    convertedTripId?: string;
    workspaceCustomerId?: string;
  };

  const headers = getAdminHeaders(config.secretKey);
  const existingRes = await fetch(
    `${config.projectUrl}/rest/v1/inbound_enquiries?id=eq.${encodeURIComponent(id)}&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  if (!existingRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to load inbound lead" }, { status: 500 });
  }
  const existingRows = (await existingRes.json()) as Array<Record<string, unknown>>;
  const lead = existingRows[0];
  if (!lead) {
    return NextResponse.json({ ok: false, message: "Inbound lead not found" }, { status: 404 });
  }

  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };

  if (body.action === "claim") {
    patch.status = "Claimed";
    patch.claimed_by_user_id = caller.userId;
    patch.claimed_at = now;
  } else if (body.action === "unclaim") {
    patch.status = "Unassigned";
    patch.claimed_by_user_id = null;
    patch.claimed_at = null;
  } else if (body.action === "archive") {
    patch.status = "Archived";
  } else if (body.action === "convert") {
    if (!body.convertedTripId) {
      return NextResponse.json({ ok: false, message: "convertedTripId is required" }, { status: 400 });
    }
    patch.status = "Converted";
    patch.converted_trip_id = body.convertedTripId;
    patch.converted_at = now;
    if (!lead.claimed_by_user_id) {
      patch.claimed_by_user_id = caller.userId;
      patch.claimed_at = now;
    }
    if (body.workspaceCustomerId) {
      patch.workspace_customer_id = body.workspaceCustomerId;
    }
  } else {
    return NextResponse.json({ ok: false, message: "Unsupported action" }, { status: 400 });
  }

  // If claiming or converting, ensure we also resolve/create workspace_customer_id if missing
  let resolvedCustomer: {
    id: string;
    customerCode: string;
    primaryName: string;
    primaryMobile: string | null;
    primaryEmail: string | null;
  } | null = null;

  if (body.action === "claim" && !lead.workspace_customer_id) {
    const mobile = typeof lead.mobile_e164 === "string" ? lead.mobile_e164.trim() : "";
    const email = typeof lead.email === "string" ? lead.email.trim().toLowerCase() : "";
    const digits = mobile.replace(/\D/g, "").slice(-10);
    const filters: string[] = [];
    if (lead.customer_account_id && typeof lead.customer_account_id === "string") {
      filters.push(`auth_user_id.eq.${encodeURIComponent(lead.customer_account_id)}`);
    }
    if (digits.length >= 7) {
      filters.push(`primary_mobile.ilike.*${digits}`);
    }
    if (email) {
      filters.push(`primary_email.ilike.${encodeURIComponent(email)}`);
    }
    if (filters.length > 0) {
      const custRes = await fetch(
        `${config.projectUrl}/rest/v1/workspace_customers?or=(${filters.join(",")})&select=id,customer_code,primary_name,primary_mobile,primary_email&limit=1`,
        { method: "GET", headers, signal: AbortSignal.timeout(4000) }
      );
      if (custRes.ok) {
        const custs = (await custRes.json()) as Array<{
          id: string;
          customer_code: string;
          primary_name: string;
          primary_mobile?: string | null;
          primary_email?: string | null;
        }>;
        if (custs[0]) {
          patch.workspace_customer_id = custs[0].id;
          resolvedCustomer = {
            id: custs[0].id,
            customerCode: custs[0].customer_code,
            primaryName: custs[0].primary_name,
            primaryMobile: custs[0].primary_mobile ?? null,
            primaryEmail: custs[0].primary_email ?? null,
          };
        }
      }
    }
  }

  const updateRes = await fetch(
    `${config.projectUrl}/rest/v1/inbound_enquiries?id=eq.${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify(patch),
      signal: AbortSignal.timeout(5000),
    }
  );

  if (!updateRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to update inbound lead" }, { status: 500 });
  }

  const updatedRows = (await updateRes.json()) as Array<Record<string, unknown>>;
  return NextResponse.json({
    ok: true,
    lead: updatedRows[0] ?? null,
    resolvedCustomer,
  });
}
