import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const statusFilter = searchParams.get("status") || "open";
  const headers = getAdminHeaders(config.secretKey);

  let statusQuery = "&status=in.(Unassigned,Claimed)";
  if (statusFilter === "Unassigned" || statusFilter === "Claimed" || statusFilter === "Converted" || statusFilter === "Archived") {
    statusQuery = `&status=eq.${encodeURIComponent(statusFilter)}`;
  } else if (statusFilter === "all") {
    statusQuery = "";
  }

  const [leadsRes, staffRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/inbound_enquiries?select=*${statusQuery}&order=created_at.desc&limit=100`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_users?select=user_id,full_name,email`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
  ]);

  if (!leadsRes.ok) {
    return NextResponse.json({ ok: false, message: "Failed to fetch inbound leads" }, { status: 500 });
  }

  const leads = (await leadsRes.json()) as Array<Record<string, unknown>>;
  const staffRows = staffRes.ok
    ? ((await staffRes.json()) as Array<{ user_id: string; full_name?: string | null; email?: string | null }>)
    : [];
  const staffMap = new Map(staffRows.map((s) => [s.user_id, s.full_name || s.email || "Advisor"]));

  const enriched = leads.map((lead) => ({
    ...lead,
    claimed_by_name:
      typeof lead.claimed_by_user_id === "string" ? staffMap.get(lead.claimed_by_user_id) || "Advisor" : null,
  }));

  const unassignedCount = enriched.filter((l) => (l as { status?: string }).status === "Unassigned").length;

  return NextResponse.json({
    ok: true,
    callerUserId: caller.userId,
    leads: enriched,
    unassignedCount,
  });
}
