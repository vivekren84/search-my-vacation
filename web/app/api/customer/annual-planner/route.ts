import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import type { AnnualVacationBreak } from "@/lib/raahi/milestone4-types";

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
  if (!config) return NextResponse.json({ ok: true, plans: [] });

  const res = await fetch(
    `${config.projectUrl}/rest/v1/raahi_annual_plans?customer_id=eq.${encodeURIComponent(
      session.customerId
    )}&order=plan_year.desc,created_at.desc`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const plans = res.ok ? await res.json() : [];
  return NextResponse.json({ ok: true, plans });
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

  const body = (await request.json()) as {
    id?: string;
    planYear?: number;
    title?: string;
    breaks?: AnnualVacationBreak[];
    sharedWithDesigner?: boolean;
  };

  if (body.id) {
    const patchRes = await fetch(
      `${config.projectUrl}/rest/v1/raahi_annual_plans?id=eq.${encodeURIComponent(
        body.id
      )}&customer_id=eq.${encodeURIComponent(session.customerId)}`,
      {
        method: "PATCH",
        headers: headers(config.secretKey, "return=representation"),
        body: JSON.stringify({
          title: (body.title || "Annual Travel Calendar").trim(),
          breaks: Array.isArray(body.breaks) ? body.breaks : [],
          shared_with_designer: Boolean(body.sharedWithDesigner),
          updated_at: new Date().toISOString(),
        }),
        signal: AbortSignal.timeout(6000),
      }
    );
    const updated = patchRes.ok ? await patchRes.json() : [];
    return NextResponse.json({ ok: patchRes.ok, plan: updated[0] || null });
  }

  const insertRes = await fetch(`${config.projectUrl}/rest/v1/raahi_annual_plans`, {
    method: "POST",
    headers: headers(config.secretKey, "return=representation"),
    body: JSON.stringify({
      customer_id: session.customerId,
      plan_year: Number(body.planYear || new Date().getFullYear() + 1),
      title: (body.title || "Annual Travel Calendar").trim(),
      breaks: Array.isArray(body.breaks) ? body.breaks : [],
      shared_with_designer: Boolean(body.sharedWithDesigner),
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!insertRes.ok) {
    return NextResponse.json({ ok: false, message: "Unable to save annual plan." }, { status: 500 });
  }
  const created = await insertRes.json();
  return NextResponse.json({ ok: true, plan: created[0] });
}
