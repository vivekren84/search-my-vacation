import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders } from "@/lib/portal/trip-helpers";
import { ANDROID_PUSH_CHANNELS } from "@/shared/constants";

const EXPO_SEND_URL = "https://exp.host/--/api/v2/push/send";
const EXPO_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const MAX_PAYLOAD_BYTES = 4096;
const MAX_EXPO_BATCH = 100;

export type PushPriority = "emergency" | "standard";
export type PushChannelId =
  | typeof ANDROID_PUSH_CHANNELS.URGENT_TRAVEL
  | typeof ANDROID_PUSH_CHANNELS.STANDARD_OPS;

export interface PushAlertInput {
  alertType: string;
  entityId: string;
  dispatchBucket: string;
  priority: PushPriority;
  safeTitle: string;
  safeBody: string;
  deepLinkData: {
    alertType: string;
    dealId?: string | null;
    dealCode?: string | null;
    route: string;
  };
  recipientUserIds: string[];
}

/**
 * Strict lock-screen PII & payload-size assertion:
 * Blocks emails, phone digit sequences (>= 8 digits), ₹ / INR currency amounts,
 * and ensures total JSON message size stays <= 4,096 bytes.
 */
export function assertNoPiiInPushPayload(payload: {
  title: string;
  body: string;
  data: Record<string, unknown>;
}): void {
  const combined = `${payload.title} ${payload.body} ${JSON.stringify(payload.data)}`;
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(combined)) {
    throw new Error("push_pii_violation: email address detected in push payload");
  }
  if (/(₹|INR\s*\d)/i.test(combined)) {
    throw new Error("push_pii_violation: currency amount detected in push payload");
  }
  const strippedDealCodes = combined.replace(/\b(DD|VD)SMV-\d{2}-\d+\b/gi, "");
  if (/(?:\+?\d[\s-]?){8,}/.test(strippedDealCodes)) {
    throw new Error("push_pii_violation: phone/ID digit sequence detected in push payload");
  }
  const byteLen = Buffer.byteLength(JSON.stringify(payload), "utf8");
  if (byteLen > MAX_PAYLOAD_BYTES) {
    throw new Error(`push_payload_too_large: ${byteLen} > ${MAX_PAYLOAD_BYTES}`);
  }
}

export function getIstHour(date = new Date()): number {
  const hourStr = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  }).format(date);
  const h = Number(hourStr);
  return Number.isFinite(h) ? h % 24 : 12;
}

export function isQuietHoursIst(date = new Date()): boolean {
  const h = getIstHour(date);
  return h >= 22 || h < 9;
}

function getExpoHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
  };
  const token = process.env.EXPO_ACCESS_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function deactivatePushToken(
  projectUrl: string,
  secretKey: string,
  tokenId: string,
  errorReason: string
) {
  await fetch(
    `${projectUrl}/rest/v1/device_push_tokens?id=eq.${encodeURIComponent(tokenId)}`,
    {
      method: "PATCH",
      headers: getAdminHeaders(secretKey),
      body: JSON.stringify({
        is_active: false,
        last_error: errorReason.slice(0, 200),
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    }
  ).catch(() => {});
}

export async function dispatchStaffPushAlerts(input: PushAlertInput): Promise<{
  sent: number;
  queued: number;
  skipped: number;
}> {
  const config = getSupabaseAdminConfig();
  if (!config || input.recipientUserIds.length === 0) {
    return { sent: 0, queued: 0, skipped: 0 };
  }

  const channelId: PushChannelId =
    input.priority === "emergency"
      ? ANDROID_PUSH_CHANNELS.URGENT_TRAVEL
      : ANDROID_PUSH_CHANNELS.STANDARD_OPS;

  assertNoPiiInPushPayload({
    title: input.safeTitle,
    body: input.safeBody,
    data: input.deepLinkData as unknown as Record<string, unknown>,
  });

  const headers = getAdminHeaders(config.secretKey);
  const quietNow = isQuietHoursIst();
  const uniqueUsers = Array.from(new Set(input.recipientUserIds.filter(Boolean)));

  // Standard alerts during 22:00–09:00 IST are queued once per user for the 09:00 IST digest
  if (input.priority === "standard" && quietNow) {
    let queued = 0;
    for (const userId of uniqueUsers) {
      const alertKey = `${input.alertType}:${input.entityId}:${userId}:queue:${input.dispatchBucket}`;
      const ins = await fetch(`${config.projectUrl}/rest/v1/push_alert_dispatch_log`, {
        method: "POST",
        headers: { ...headers, Prefer: "resolution=ignore-duplicates" },
        body: JSON.stringify({
          alert_key: alertKey,
          alert_type: input.alertType,
          entity_id: input.entityId,
          recipient_user_id: userId,
          device_token_id: null,
          priority: input.priority,
          channel_id: channelId,
          safe_title: input.safeTitle,
          safe_body: input.safeBody,
          deep_link_data: input.deepLinkData,
          status: "queued_quiet_hours",
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);
      if (ins?.ok) queued += 1;
    }
    return { sent: 0, queued, skipped: 0 };
  }

  // Fetch all active push tokens for target users (supports up to 2 phones per user)
  const userListFilter = uniqueUsers.map((id) => `"${id}"`).join(",");
  const tokensRes = await fetch(
    `${config.projectUrl}/rest/v1/device_push_tokens?is_active=eq.true&user_id=in.(${encodeURIComponent(userListFilter)})&select=id,user_id,device_id,expo_push_token`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  ).catch(() => null);

  const rawTokenRows = tokensRes?.ok
    ? ((await tokensRes.json()) as Array<{
        id: string;
        user_id: string;
        device_id: string;
        expo_push_token: string;
      }>)
    : [];

  if (rawTokenRows.length === 0) {
    return { sent: 0, queued: 0, skipped: uniqueUsers.length };
  }

  // Verify linked staff_devices are not revoked and mobile sessions are within the 24h login_at ceiling
  const deviceIds = Array.from(new Set(rawTokenRows.map((r) => r.device_id).filter(Boolean)));
  const deviceFilter = deviceIds.map((id) => `"${id}"`).join(",");
  const devicesRes =
    deviceIds.length > 0
      ? await fetch(
          `${config.projectUrl}/rest/v1/staff_devices?id=in.(${encodeURIComponent(deviceFilter)})&select=id,platform,login_at,revoked_at`,
          { method: "GET", headers, signal: AbortSignal.timeout(5000) }
        ).catch(() => null)
      : null;

  const deviceRows = devicesRes?.ok
    ? ((await devicesRes.json()) as Array<{
        id: string;
        platform: string;
        login_at: string;
        revoked_at: string | null;
      }>)
    : [];
  const deviceMap = new Map(deviceRows.map((d) => [d.id, d]));

  const nowMs = Date.now();
  const maxMobileAgeMs = 24 * 60 * 60 * 1000;
  const tokenRows: Array<{ id: string; user_id: string; expo_push_token: string }> = [];
  let suppressedRevoked = 0;

  for (const row of rawTokenRows) {
    const dev = deviceMap.get(row.device_id);
    const loginMs = dev?.login_at ? new Date(dev.login_at).getTime() : NaN;
    const isExpiredMobile =
      !dev ||
      dev.revoked_at !== null ||
      (dev.platform !== "web" && (!Number.isFinite(loginMs) || nowMs - loginMs > maxMobileAgeMs));

    if (isExpiredMobile) {
      suppressedRevoked += 1;
      await deactivatePushToken(config.projectUrl, config.secretKey, row.id, "suppressed_revoked");
      continue;
    }

    tokenRows.push({ id: row.id, user_id: row.user_id, expo_push_token: row.expo_push_token });
  }

  if (tokenRows.length === 0) {
    return { sent: 0, queued: 0, skipped: uniqueUsers.length + suppressedRevoked };
  }

  const pendingDeliveries: Array<{
    alertKey: string;
    userId: string;
    tokenId: string;
    expoPushToken: string;
  }> = [];

  for (const row of tokenRows) {
    const alertKey = `${input.alertType}:${input.entityId}:${row.user_id}:${row.id}:${input.dispatchBucket}`;
    // Claim per-device alert_key before sending to guarantee zero duplicate pushes
    const claimRes = await fetch(`${config.projectUrl}/rest/v1/push_alert_dispatch_log`, {
      method: "POST",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({
        alert_key: alertKey,
        alert_type: input.alertType,
        entity_id: input.entityId,
        recipient_user_id: row.user_id,
        device_token_id: row.id,
        priority: input.priority,
        channel_id: channelId,
        safe_title: input.safeTitle,
        safe_body: input.safeBody,
        deep_link_data: input.deepLinkData,
        status: "sent",
        sent_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(4000),
    }).catch(() => null);

    if (claimRes?.ok) {
      pendingDeliveries.push({
        alertKey,
        userId: row.user_id,
        tokenId: row.id,
        expoPushToken: row.expo_push_token,
      });
    }
  }

  let sent = 0;
  for (let i = 0; i < pendingDeliveries.length; i += MAX_EXPO_BATCH) {
    const chunk = pendingDeliveries.slice(i, i + MAX_EXPO_BATCH);
    const messages = chunk.map((d) => ({
      to: d.expoPushToken,
      title: input.safeTitle,
      body: input.safeBody,
      data: input.deepLinkData,
      channelId,
      priority: input.priority === "emergency" ? "high" : "default",
      sound: "default",
    }));

    const expoRes = await fetch(EXPO_SEND_URL, {
      method: "POST",
      headers: getExpoHeaders(),
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);

    const expoJson = expoRes?.ok
      ? ((await expoRes.json().catch(() => ({}))) as {
          data?: Array<{ status?: string; id?: string; message?: string; details?: { error?: string } }>;
        })
      : null;

    const tickets = Array.isArray(expoJson?.data) ? expoJson.data : [];
    for (let idx = 0; idx < chunk.length; idx++) {
      const target = chunk[idx];
      const ticket = tickets[idx];
      if (!ticket || ticket.status === "error") {
        const errCode = ticket?.details?.error || ticket?.message || "expo_send_failed";
        if (errCode === "DeviceNotRegistered") {
          await deactivatePushToken(config.projectUrl, config.secretKey, target.tokenId, errCode);
        }
        await fetch(
          `${config.projectUrl}/rest/v1/push_alert_dispatch_log?alert_key=eq.${encodeURIComponent(target.alertKey)}`,
          {
            method: "PATCH",
            headers,
            body: JSON.stringify({ status: "failed", last_error: String(errCode).slice(0, 200) }),
            signal: AbortSignal.timeout(4000),
          }
        ).catch(() => {});
      } else {
        sent += 1;
        if (ticket.id) {
          await fetch(
            `${config.projectUrl}/rest/v1/push_alert_dispatch_log?alert_key=eq.${encodeURIComponent(target.alertKey)}`,
            {
              method: "PATCH",
              headers,
              body: JSON.stringify({ expo_ticket_id: ticket.id }),
              signal: AbortSignal.timeout(4000),
            }
          ).catch(() => {});
        }
      }
    }
  }

  return { sent, queued: 0, skipped: 0 };
}

/**
 * Resilient 09:00–21:59 IST morning digest flush for overnight queued_quiet_hours rows.
 */
export async function flushQuietHoursDigestIfDue(): Promise<number> {
  if (isQuietHoursIst()) return 0;
  const config = getSupabaseAdminConfig();
  if (!config) return 0;
  const headers = getAdminHeaders(config.secretKey);

  const qRes = await fetch(
    `${config.projectUrl}/rest/v1/push_alert_dispatch_log?status=eq.queued_quiet_hours&select=id,recipient_user_id&limit=500`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  ).catch(() => null);

  if (!qRes?.ok) return 0;
  const rows = (await qRes.json()) as Array<{ id: string; recipient_user_id: string }>;
  if (rows.length === 0) return 0;

  const byUser = new Map<string, string[]>();
  for (const r of rows) {
    const list = byUser.get(r.recipient_user_id) || [];
    list.push(r.id);
    byUser.set(r.recipient_user_id, list);
  }

  let digestsSent = 0;
  const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

  for (const [userId, ids] of byUser.entries()) {
    // Atomically mark queued rows as digest_sent before sending to prevent duplicate summaries
    const idList = ids.map((id) => `"${id}"`).join(",");
    await fetch(
      `${config.projectUrl}/rest/v1/push_alert_dispatch_log?id=in.(${encodeURIComponent(idList)})&status=eq.queued_quiet_hours`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status: "digest_sent", sent_at: new Date().toISOString() }),
        signal: AbortSignal.timeout(4000),
      }
    ).catch(() => {});

    const res = await dispatchStaffPushAlerts({
      alertType: "morning_digest",
      entityId: `${userId}-${todayIst}`,
      dispatchBucket: `${todayIst}-${ids.length}`,
      priority: "standard",
      safeTitle: "Morning Operational Digest",
      safeBody: `You have ${ids.length} overnight alert${ids.length === 1 ? "" : "s"} pending — tap to open Task Inbox`,
      deepLinkData: {
        alertType: "morning_digest",
        route: "/(tabs)/tasks",
      },
      recipientUserIds: [userId],
    });
    digestsSent += res.sent;
  }

  return digestsSent;
}

/**
 * Polls Expo push receipts for tickets > 15 minutes old and deactivates DeviceNotRegistered tokens.
 */
export async function pollExpoPushReceipts(): Promise<number> {
  const config = getSupabaseAdminConfig();
  if (!config) return 0;
  const headers = getAdminHeaders(config.secretKey);
  const cutoffIso = new Date(Date.now() - 15 * 60 * 1000).toISOString();

  const res = await fetch(
    `${config.projectUrl}/rest/v1/push_alert_dispatch_log?status=eq.sent&expo_ticket_id=not.is.null&receipt_checked_at=is.null&sent_at=lte.${encodeURIComponent(cutoffIso)}&select=id,expo_ticket_id,device_token_id&limit=200`,
    { method: "GET", headers, signal: AbortSignal.timeout(5000) }
  ).catch(() => null);

  if (!res?.ok) return 0;
  const rows = (await res.json()) as Array<{
    id: string;
    expo_ticket_id: string;
    device_token_id: string | null;
  }>;
  if (rows.length === 0) return 0;

  const ticketIds = Array.from(new Set(rows.map((r) => r.expo_ticket_id).filter(Boolean)));
  const recRes = await fetch(EXPO_RECEIPTS_URL, {
    method: "POST",
    headers: getExpoHeaders(),
    body: JSON.stringify({ ids: ticketIds }),
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);

  if (!recRes?.ok) return 0;
  const recJson = (await recRes.json().catch(() => ({}))) as {
    data?: Record<string, { status?: string; message?: string; details?: { error?: string } }>;
  };
  const receipts = recJson.data || {};
  const nowIso = new Date().toISOString();
  let checked = 0;

  for (const row of rows) {
    const r = receipts[row.expo_ticket_id];
    if (!r) continue;
    checked += 1;
    const errCode = r.status === "error" ? r.details?.error || r.message || "receipt_error" : "ok";
    if (errCode === "DeviceNotRegistered" && row.device_token_id) {
      await deactivatePushToken(config.projectUrl, config.secretKey, row.device_token_id, errCode);
    }
    await fetch(
      `${config.projectUrl}/rest/v1/push_alert_dispatch_log?id=eq.${encodeURIComponent(row.id)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({
          receipt_checked_at: nowIso,
          receipt_status: String(errCode).slice(0, 120),
        }),
        signal: AbortSignal.timeout(4000),
      }
    ).catch(() => {});
  }

  return checked;
}
