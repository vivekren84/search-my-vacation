import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { sanitizeScorecardForCustomer } from "@/lib/raahi/milestone4-service";
import type { DealAuditScorecard } from "@/lib/raahi/milestone4-types";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

export async function GET() {
  const config = getSupabaseAdminConfig();
  if (!config) return NextResponse.json({ ok: true, audits: [] });

  const res = await fetch(
    `${config.projectUrl}/rest/v1/deal_audit_requests?select=*,customer_accounts(full_name,email,mobile_e164)&order=created_at.desc&limit=50`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const audits = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, audits });
}

export async function PATCH(request: Request) {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    id?: string;
    status?: "pending" | "in_review" | "completed";
    scorecard?: DealAuditScorecard;
  };

  if (!body.id) {
    return NextResponse.json({ ok: false, message: "Missing audit id" }, { status: 400 });
  }

  const patchPayload: Record<string, unknown> = {
    status: body.status || "completed",
    updated_at: new Date().toISOString(),
  };
  if (body.scorecard) {
    patchPayload.scorecard = sanitizeScorecardForCustomer(body.scorecard);
  }

  const patchRes = await fetch(
    `${config.projectUrl}/rest/v1/deal_audit_requests?id=eq.${encodeURIComponent(body.id)}`,
    {
      method: "PATCH",
      headers: headers(config.secretKey, "return=representation"),
      body: JSON.stringify(patchPayload),
      signal: AbortSignal.timeout(6000),
    }
  );

  if (!patchRes.ok) {
    return NextResponse.json({ ok: false, message: "Unable to update Deal Audit." }, { status: 500 });
  }
  const updated = await patchRes.json();
  return NextResponse.json({ ok: true, audit: updated[0] });
}
