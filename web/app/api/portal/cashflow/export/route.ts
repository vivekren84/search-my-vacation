import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { ADMIN_ONLY_ROLES, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { GET as getCashflowData } from "../route";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_ONLY_ROLES.has(caller.role)) {
    return NextResponse.json({ ok: false, message: "Forbidden" }, { status: 403 });
  }

  const dataRes = await getCashflowData(request);
  if (!dataRes.ok) return dataRes;
  const payload = (await dataRes.json()) as {
    fy: { fyCode: string; label: string };
    kpis: Record<string, number>;
    expenses: Array<Record<string, unknown>>;
    reserves: Array<Record<string, unknown>>;
    committedTrips: Array<Record<string, unknown>>;
    pipelineTrips: Array<Record<string, unknown>>;
  };

  const wb = new ExcelJS.Workbook();
  const summarySheet = wb.addWorksheet("Summary");
  summarySheet.columns = [
    { header: "Metric", key: "metric", width: 34 },
    { header: "Amount (INR)", key: "amount", width: 20 },
  ];
  summarySheet.addRows([
    { metric: "Financial Year", amount: payload.fy.label },
    { metric: "Bank Balance (Zoho / Effective)", amount: payload.kpis.effectiveBankBalanceInr },
    { metric: "Confirmed Client Due", amount: payload.kpis.confirmedClientDueInr },
    { metric: "Confirmed Vendor Due", amount: payload.kpis.confirmedVendorDueInr },
    { metric: "Pending Output GST (PAID Invoices)", amount: payload.kpis.pendingOutputGstInr },
    { metric: "Committed Cash", amount: payload.kpis.committedCashInr },
    { metric: "Total Foreseen Expenses", amount: payload.kpis.totalForeseenExpensesInr },
    { metric: "Net After Expenses", amount: payload.kpis.netAfterExpensesInr },
    { metric: "Pipeline Forecast (Est. Net)", amount: payload.kpis.pipelineEstimatedNetInr },
    { metric: "Projected FY-End Net", amount: payload.kpis.projectedFyEndNetInr },
  ]);

  const expSheet = wb.addWorksheet("Foreseen Expenses");
  expSheet.columns = [
    { header: "Item", key: "item", width: 30 },
    { header: "Mode", key: "mode", width: 14 },
    { header: "Monthly Rate", key: "rate", width: 16 },
    { header: "Months", key: "months", width: 12 },
    { header: "Amount (INR)", key: "amount", width: 16 },
    { header: "Actual Paid (INR)", key: "paid", width: 18 },
    { header: "Notes", key: "notes", width: 30 },
  ];
  for (const e of payload.expenses) {
    expSheet.addRow({
      item: e.item_name,
      mode: e.entry_mode,
      rate: e.monthly_rate ?? "",
      months: e.months_remaining ?? "",
      amount: Number(e.amount_inr ?? 0),
      paid: Number(e.actual_paid_inr ?? 0),
      notes: e.notes ?? "",
    });
  }

  const tripsSheet = wb.addWorksheet("Trips Cashflow");
  tripsSheet.columns = [
    { header: "Trip Ref", key: "ref", width: 16 },
    { header: "Client", key: "client", width: 24 },
    { header: "Destination", key: "dest", width: 20 },
    { header: "Start Date", key: "start", width: 14 },
    { header: "Stage", key: "stage", width: 14 },
    { header: "Client Due", key: "clientDue", width: 14 },
    { header: "Vendor Due", key: "vendorDue", width: 14 },
    { header: "Output GST Due", key: "gstDue", width: 16 },
  ];
  for (const t of payload.committedTrips) {
    tripsSheet.addRow({
      ref: t.dealReferenceId,
      client: t.customerName,
      dest: t.destination,
      start: t.startDate ?? "",
      stage: t.displayStage,
      clientDue: Number(t.clientDueInr ?? 0),
      vendorDue: Number(t.vendorDueInr ?? 0),
      gstDue: Number(t.outputGstDueInr ?? 0),
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="smv-cashflow-${payload.fy.fyCode}.xlsx"`,
    },
  });
}
