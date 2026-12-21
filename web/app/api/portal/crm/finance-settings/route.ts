import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { validateTanNumber } from "@/lib/portal/r172-financial-controls";

export const runtime = "nodejs";

const ADMIN_FINANCE_ROLES = new Set(["super_admin", "administrator"]);

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_FINANCE_ROLES.has(caller.role)) {
    return NextResponse.json({ ok: false, message: "Forbidden: Admin/Super Admin only" }, { status: 403 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const { searchParams } = new URL(request.url);
  const exportMode = searchParams.get("export");

  if (exportMode === "tcs_csv") {
    const tripsRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?trip_type=eq.International&tcs_amount=gt.0&select=deal_reference_id,destination,zoho_invoice_number,total_selling_price,tcs_rate,tcs_amount,payer_pan_provided,start_date,workspace_customers(primary_name,customer_code)&order=start_date.asc.nullslast`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    );
    const rows: Array<Record<string, any>> = tripsRes.ok ? await tripsRes.json() : [];
    const csvLines = [
      "Deal Reference,Customer Code,Client Name,Destination,Zoho Invoice,Package Value (INR),PAN Provided,TCS Rate (%),TCS Amount (INR),Departure Date",
      ...rows.map((r) => {
        const cust = r.workspace_customers || {};
        const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
        return [
          esc(r.deal_reference_id),
          esc(cust.customer_code),
          esc(cust.primary_name),
          esc(r.destination),
          esc(r.zoho_invoice_number || "Pending"),
          Number(r.total_selling_price || 0).toFixed(2),
          r.payer_pan_provided ? "Yes (2%)" : "No (5%)",
          Number(r.tcs_rate || 0).toFixed(2),
          Number(r.tcs_amount || 0).toFixed(2),
          esc(r.start_date || ""),
        ].join(",");
      }),
    ];
    return new NextResponse(csvLines.join("\n"), {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="smv-quarterly-tcs-export-${new Date().toISOString().slice(0, 10)}.csv"`,
      },
    });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_finance_settings?id=eq.default&select=*`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  );
  const data = res.ok ? ((await res.json()) as Array<Record<string, unknown>>) : [];
  const settings = data[0] ?? {
    id: "default",
    tcs_enabled: false,
    tan_number: null,
    min_margin_alert_pct: 12,
  };

  return NextResponse.json({ ok: true, settings });
}

export async function PATCH(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_FINANCE_ROLES.has(caller.role)) {
    return NextResponse.json({ ok: false, message: "Forbidden: Admin/Super Admin only" }, { status: 403 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    tcsEnabled?: boolean;
    tanNumber?: string | null;
    minMarginAlertPct?: number;
  };

  const cleanTan = body.tanNumber ? body.tanNumber.trim().toUpperCase() : null;
  if (cleanTan !== null && cleanTan !== "" && !validateTanNumber(cleanTan)) {
    return NextResponse.json(
      { ok: false, message: "Invalid TAN format. Expected 10 characters (e.g., CHEA12345B)." },
      { status: 400 }
    );
  }

  // Strict MH-03 Risk Mitigation: Never allow TCS ON without a valid TAN
  if (body.tcsEnabled && !validateTanNumber(cleanTan)) {
    return NextResponse.json(
      { ok: false, message: "Cannot enable 2% TCS until a valid 10-character SMV TAN number is entered." },
      { status: 400 }
    );
  }

  const minMargin = Number(body.minMarginAlertPct ?? 12);
  if (Number.isNaN(minMargin) || minMargin < 0 || minMargin > 100) {
    return NextResponse.json(
      { ok: false, message: "Margin alert threshold must be between 0% and 100%." },
      { status: 400 }
    );
  }

  const headers = {
    ...getAdminHeaders(config.secretKey),
    Prefer: "return=representation,resolution=merge-duplicates",
  };

  const res = await fetch(`${config.projectUrl}/rest/v1/workspace_finance_settings`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: "default",
      tcs_enabled: Boolean(body.tcsEnabled),
      tan_number: cleanTan || null,
      min_margin_alert_pct: minMargin,
      updated_by: caller.userId || null,
      updated_at: new Date().toISOString(),
    }),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    return NextResponse.json({ ok: false, message: "Failed to save finance settings." }, { status: 500 });
  }

  const saved = (await res.json()) as Array<Record<string, unknown>>;
  return NextResponse.json({ ok: true, settings: saved[0] });
}
