import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { ADMIN_ONLY_ROLES, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { runReconciliationPreview } from "@/lib/portal/reconciliation-engine";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  if (!ADMIN_ONLY_ROLES.has(caller.role)) {
    return NextResponse.json(
      { ok: false, message: "Reconciliation Wizard is restricted to Super Admin & Administrator." },
      { status: 403 }
    );
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const preview = await runReconciliationPreview({
    projectUrl: config.projectUrl,
    secretKey: config.secretKey,
    adminUserId: caller.userId,
  });

  return NextResponse.json(preview);
}
