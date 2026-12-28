import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders } from "@/lib/portal/trip-helpers";
import { dispatchStaffPushAlerts, type PushPriority } from "@/lib/portal/push-dispatcher";
import { getIstDateIso } from "@/shared/placard-rules";

async function getActiveStaffIdsByRoles(roles?: string[]): Promise<string[]> {
  const config = getSupabaseAdminConfig();
  if (!config) return [];
  const roleFilter = roles?.length
    ? `&role=in.(${roles.map((r) => encodeURIComponent(r)).join(",")})`
    : "";
  const res = await fetch(
    `${config.projectUrl}/rest/v1/workspace_users?deactivated_at=is.null${roleFilter}&select=user_id`,
    { method: "GET", headers: getAdminHeaders(config.secretKey), signal: AbortSignal.timeout(4000) }
  ).catch(() => null);
  if (!res?.ok) return [];
  const rows = (await res.json()) as Array<{ user_id?: string }>;
  return rows.map((r) => String(r.user_id || "")).filter(Boolean);
}

export async function dispatchRoleTargetedPushEvent(params: {
  roles?: string[];
  alertType: string;
  entityId: string;
  priority: PushPriority;
  safeTitle: string;
  safeBody: string;
  route: string;
  dealId?: string | null;
  dealCode?: string | null;
}): Promise<void> {
  try {
    const recipientUserIds = await getActiveStaffIdsByRoles(params.roles);
    if (recipientUserIds.length === 0) return;
    await dispatchStaffPushAlerts({
      alertType: params.alertType,
      entityId: params.entityId,
      dispatchBucket: getIstDateIso(0),
      priority: params.priority,
      safeTitle: params.safeTitle,
      safeBody: params.safeBody,
      deepLinkData: {
        alertType: params.alertType,
        dealId: params.dealId || null,
        dealCode: params.dealCode || null,
        route: params.route,
      },
      recipientUserIds,
    });
  } catch {
    // Non-blocking push notification hook
  }
}
