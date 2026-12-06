import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";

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
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) return NextResponse.json({ ok: true, audits: [] });

  const res = await fetch(
    `${config.projectUrl}/rest/v1/deal_audit_requests?customer_id=eq.${encodeURIComponent(
      session.customerId
    )}&order=created_at.desc&limit=25`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const audits = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, audits });
}

export async function POST(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Please sign in to submit a Deal Audit." }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    destinationName?: string;
    quotedPriceText?: string;
    quoteUrl?: string;
    quoteSummary?: string;
    travelMonth?: string;
    nights?: number;
    selectedMemberIds?: string[];
  };

  if (!body.destinationName?.trim() || (!body.quoteUrl?.trim() && !body.quoteSummary?.trim())) {
    return NextResponse.json(
      { ok: false, message: "Please enter the destination and paste the quote URL or package summary." },
      { status: 400 }
    );
  }

  const insertRes = await fetch(`${config.projectUrl}/rest/v1/deal_audit_requests`, {
    method: "POST",
    headers: headers(config.secretKey, "return=representation"),
    body: JSON.stringify({
      customer_id: session.customerId,
      destination_name: body.destinationName.trim(),
      quoted_price_text: (body.quotedPriceText || "").trim(),
      quote_url: (body.quoteUrl || "").trim(),
      quote_summary: (body.quoteSummary || "").trim(),
      travel_month: (body.travelMonth || "December").trim(),
      nights: Math.max(1, Number(body.nights ?? 5)),
      selected_member_ids: Array.isArray(body.selectedMemberIds) ? body.selectedMemberIds : [],
      status: "pending",
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (!insertRes.ok) {
    return NextResponse.json({ ok: false, message: "Unable to submit Deal Audit." }, { status: 500 });
  }
  const created = await insertRes.json();
  return NextResponse.json({ ok: true, audit: created[0] });
}
