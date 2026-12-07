import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildFinancialGovernanceCsv(
  rows: Array<{
    deal_reference_id?: string | null;
    destination?: string | null;
    travel_year?: number | null;
    travel_month?: string | null;
    deal_stage?: string | null;
    payment_status?: string | null;
    trip_status?: string | null;
    quote_price?: number | string | null;
    actual_cost?: number | string | null;
    pre_tax_amount?: number | string | null;
    gst_amount?: number | string | null;
    profit?: number | string | null;
    workspace_customers?: {
      primary_name?: string | null;
      customer_code?: string | null;
    } | null;
  }>
): string {
  const header = [
    "Deal ID",
    "Client Code",
    "Client Name",
    "Destination",
    "Travel Window",
    "Stage",
    "Payment Status",
    "Trip Status",
    "Gross Booking (INR)",
    "Actual Cost (INR)",
    "Pre-Tax Margin (INR)",
    "5% Margin-Inclusive GST (INR)",
    "Realized Profit (INR)",
  ];

  const lines = [header.map(escapeCsvCell).join(",")];

  for (const r of rows) {
    const gross = Number(r.quote_price ?? 0);
    const actual = Number(r.actual_cost ?? 0);
    const preTax = Number(r.pre_tax_amount ?? 0);
    const gst = Number(r.gst_amount ?? 0);
    const profit = Number(r.profit ?? (gross - actual));
    const windowLabel = r.travel_month
      ? `${r.travel_month} ${r.travel_year ?? ""}`.trim()
      : String(r.travel_year ?? "");

    lines.push(
      [
        r.deal_reference_id || "",
        r.workspace_customers?.customer_code || "",
        r.workspace_customers?.primary_name || "",
        r.destination || "",
        windowLabel,
        r.deal_stage || "",
        r.payment_status || "",
        r.trip_status || "",
        gross.toFixed(2),
        actual.toFixed(2),
        preTax.toFixed(2),
        gst.toFixed(2),
        profit.toFixed(2),
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  return `\uFEFF${lines.join("\r\n")}`;
}

export async function GET(request: Request) {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const callerEmail = searchParams.get("email")?.trim() || "";
  const callerRoleParam = searchParams.get("role")?.trim() || "";

  const caller = await resolveStaffCaller(request, callerEmail, null, callerRoleParam);
  const effectiveRole = caller.role || callerRoleParam;

  if (effectiveRole !== "super_admin" && effectiveRole !== "administrator") {
    return NextResponse.json(
      { ok: false, message: "Only Super Admin or Administrator can export financial CSV." },
      { status: 403 }
    );
  }

  const headers = getAdminHeaders(config.secretKey);
  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_trips?select=deal_reference_id,destination,travel_year,travel_month,deal_stage,payment_status,trip_status,quote_price,actual_cost,pre_tax_amount,gst_amount,profit,workspace_customers(primary_name,customer_code)&order=created_at.desc&limit=1000`,
    { method: "GET", headers, signal: AbortSignal.timeout(8000) }
  );

  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to load financial trips" }, { status: 500 });
  }

  const rows = await res.json();
  const csv = buildFinancialGovernanceCsv(Array.isArray(rows) ? rows : []);

  // US-017 Audit Log (best-effort)
  await fetch(`${config.projectUrl}/rest/v1/workspace_audit_logs`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      actor_email: callerEmail || "portal-admin",
      action: "FINANCIAL_CSV_EXPORTED",
      target_type: "workspace_trips",
      details: { rowCount: Array.isArray(rows) ? rows.length : 0 },
    }),
  }).catch(() => {});

  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="SMV_Financial_Governance_Export_${ymd}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
