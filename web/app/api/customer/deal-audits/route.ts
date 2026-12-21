import { NextResponse } from "next/server";
import { isRaahiCrmEnabled } from "@/config/raahi.config";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import {
  resolveEffectiveMembership,
  type CreditLedgerRecord,
  type SubscriptionRecord,
} from "@/lib/raahi/membership-service";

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
  if (!isRaahiCrmEnabled()) {
    return NextResponse.json(
      {
        ok: false,
        code: "raahi_disabled",
        message: "Compare Deals is currently disabled while Raahi is being finalized.",
      },
      { status: 503 }
    );
  }
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json(
      { ok: false, message: "Please sign in to submit a Compare Deals request." },
      { status: 401 }
    );
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  // R161-03: Gate Compare Deals to paid Raahi Trip Pass / Raahi Travel Club members with remaining quota
  const [subsRes, creditsRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/customer_subscriptions?customer_id=eq.${encodeURIComponent(
        session.customerId
      )}&order=created_at.desc`,
      { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/customer_credit_ledger?customer_id=eq.${encodeURIComponent(
        session.customerId
      )}&order=created_at.desc`,
      { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
    ),
  ]);

  const subs: SubscriptionRecord[] = subsRes.ok ? await subsRes.json() : [];
  const credits: CreditLedgerRecord[] = creditsRes.ok ? await creditsRes.json() : [];
  const membership = resolveEffectiveMembership(subs, credits);

  if (!membership.activeSubscription || membership.dealAuditsRemaining <= 0) {
    return NextResponse.json(
      {
        ok: false,
        code: "compare_deals_pass_required",
        message:
          "Compare Deals is included with Raahi Trip Pass (₹999) and Raahi Travel Club (₹1,499/yr). Upgrade your pass to submit a quote for comparison.",
      },
      { status: 403 }
    );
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
    return NextResponse.json({ ok: false, message: "Unable to submit Compare Deals request." }, { status: 500 });
  }

  // Decrement remaining quota on the active subscription
  await fetch(
    `${config.projectUrl}/rest/v1/customer_subscriptions?id=eq.${encodeURIComponent(
      membership.activeSubscription.id
    )}`,
    {
      method: "PATCH",
      headers: headers(config.secretKey),
      body: JSON.stringify({
        deal_audit_quota_used: membership.activeSubscription.deal_audit_quota_used + 1,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(6000),
    }
  );

  const created = await insertRes.json();
  return NextResponse.json({
    ok: true,
    audit: created[0],
    dealAuditsRemaining: Math.max(0, membership.dealAuditsRemaining - 1),
  });
}
