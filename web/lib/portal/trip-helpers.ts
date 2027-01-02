import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  parseCookieValue,
  STAFF_ACCESS_COOKIE,
  verifyCookieMutationCsrf,
} from "@/lib/portal/staff-session";
import {
  decodeVerifiedJwtSessionId,
  validateStaffDeviceSession,
} from "@/lib/portal/staff-devices";

export function noStoreJson(body: unknown, init?: ResponseInit): NextResponse {
  const res = NextResponse.json(body, init);
  res.headers.set("Cache-Control", "private, no-store, max-age=0");
  res.headers.set("Pragma", "no-cache");
  res.headers.set("Vary", "Cookie, Authorization");
  return res;
}

export const DIRECT_FINANCIAL_ROLES = new Set([
  "super_admin",
  "administrator",
  "privilege_user",
]);

export const FINANCIAL_VIEW_ROLES = new Set([
  "super_admin",
  "administrator",
  "privilege_user",
  "desk_user",
]);

export const ADMIN_ONLY_ROLES = new Set(["super_admin", "administrator"]);

export function hasProhibitedBrandTerm(payload: unknown): boolean {
  const str = typeof payload === "string" ? payload : JSON.stringify(payload || "");
  return /\b(luxury|atelier|bespoke)\b/i.test(str);
}

export function normalizeMobileE164(raw?: string | null): string | null {
  if (!raw || !raw.trim()) return null;
  const digits = raw.trim().replace(/[^0-9+]/g, "");
  if (/^[0-9]{10}$/.test(digits)) return `+91${digits}`;
  if (/^91[0-9]{10}$/.test(digits)) return `+${digits}`;
  if (/^\+[0-9]{8,15}$/.test(digits)) return digits;
  return raw.trim();
}

export function computeFormula1Financials(quote: number, cost: number) {
  const grossMargin = quote - cost;
  if (grossMargin <= 0) {
    return {
      gstAmount: 0,
      profit: Math.round(grossMargin * 100) / 100,
      preTaxAmount: Math.round(quote * 100) / 100,
    };
  }
  const netProfit = grossMargin / 1.05;
  const gst = grossMargin - netProfit;
  const preTax = quote - gst;
  return {
    gstAmount: Math.round(gst * 100) / 100,
    profit: Math.round(netProfit * 100) / 100,
    preTaxAmount: Math.round(preTax * 100) / 100,
  };
}

export function getAdminHeaders(secretKey: string, extra?: Record<string, string>) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

export interface ResolvedStaffCaller {
  email: string;
  role: string;
  userId: string | null;
  displayName: string;
  sessionId: string | null;
  deviceId: string | null;
  authStatus: 200 | 401 | 403;
  authCode?: "UNAUTHORIZED" | "FORBIDDEN" | "DEVICE_REVOKED" | "SESSION_EXPIRED_DAILY";
  authSource: "bearer" | "cookie" | "none";
}

export async function resolveStaffCaller(
  request: Request,
  optionsOrLegacy?: { skipActivityBump?: boolean } | string | null,
  ..._legacyArgs: unknown[]
): Promise<ResolvedStaffCaller> {
  const options =
    optionsOrLegacy && typeof optionsOrLegacy === "object" ? optionsOrLegacy : undefined;
  const unauthenticated = (
    status: 401 | 403 = 401,
    authCode: ResolvedStaffCaller["authCode"] = status === 403 ? "FORBIDDEN" : "UNAUTHORIZED"
  ): ResolvedStaffCaller => ({
    email: "",
    role: "",
    userId: null,
    displayName: "",
    sessionId: null,
    deviceId: null,
    authStatus: status,
    authCode,
    authSource: "none",
  });

  const config = getSupabaseAdminConfig();
  if (!config) return unauthenticated(401);

  const authHeader = request.headers.get("authorization") || "";
  const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
  const bearerToken = bearerMatch?.[1]?.trim() || null;
  const cookieToken = !bearerToken
    ? parseCookieValue(request.headers.get("cookie"), STAFF_ACCESS_COOKIE)
    : null;

  const jwt = bearerToken || cookieToken;
  const authSource: "bearer" | "cookie" = bearerToken ? "bearer" : "cookie";

  if (!jwt) {
    return unauthenticated(401);
  }

  // CSRF check for cookie-authenticated mutations only (Bearer mobile requests exempt)
  if (authSource === "cookie" && !verifyCookieMutationCsrf(request)) {
    return unauthenticated(403);
  }

  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    config.secretKey;

  try {
    const userRes = await fetch(`${config.projectUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${jwt}`,
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!userRes.ok) {
      return unauthenticated(401);
    }

    const authUser = (await userRes.json()) as {
      id?: string;
      email?: string;
      user_metadata?: { full_name?: string };
    };
    if (!authUser?.id || !authUser?.email) {
      return unauthenticated(401);
    }

    const headers = getAdminHeaders(config.secretKey);
    const wuRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_users?user_id=eq.${encodeURIComponent(authUser.id)}&deactivated_at=is.null&select=user_id,role,display_name&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );

    if (!wuRes.ok) {
      return unauthenticated(403);
    }
    const wuRows = (await wuRes.json()) as Array<{
      user_id?: string;
      role?: string;
      display_name?: string;
    }>;
    const wu = wuRows?.[0];
    if (!wu?.user_id || !wu?.role) {
      // Valid Supabase JWT (e.g. customer account or deactivated staff) -> 403 Forbidden
      return unauthenticated(403, "FORBIDDEN");
    }

    const sessionId = decodeVerifiedJwtSessionId(jwt);
    const deviceCheck = await validateStaffDeviceSession({
      userId: wu.user_id,
      sessionId,
      authSource,
      skipActivityBump: options?.skipActivityBump,
    });
    if (!deviceCheck.ok) {
      return unauthenticated(401, deviceCheck.code || "DEVICE_REVOKED");
    }

    return {
      email: authUser.email.toLowerCase().trim(),
      role: wu.role.toLowerCase().trim(),
      userId: wu.user_id,
      displayName: wu.display_name || authUser.user_metadata?.full_name || authUser.email.split("@")[0],
      sessionId,
      deviceId: deviceCheck.deviceId || null,
      authStatus: 200,
      authSource,
    };
  } catch {
    return unauthenticated(401, "UNAUTHORIZED");
  }
}

export async function requireStaffCaller(
  request: Request,
  allowedRoles?: Set<string> | string[],
  options?: { skipActivityBump?: boolean }
): Promise<{ ok: true; caller: ResolvedStaffCaller } | { ok: false; response: NextResponse }> {
  const caller = await resolveStaffCaller(request, options);
  if (caller.authStatus !== 200 || !caller.email) {
    return {
      ok: false,
      response: noStoreJson(
        {
          ok: false,
          code: caller.authCode || (caller.authStatus === 403 ? "FORBIDDEN" : "UNAUTHORIZED"),
          message:
            caller.authCode === "SESSION_EXPIRED_DAILY"
              ? "Daily 24-hour session expired. Please sign in again."
              : caller.authCode === "DEVICE_REVOKED"
                ? "Device session has been revoked. Please sign in again."
                : caller.authStatus === 403
                  ? "Forbidden: active staff access required."
                  : "Unauthorized",
        },
        { status: caller.authStatus === 403 ? 403 : 401 }
      ),
    };
  }
  if (allowedRoles) {
    const allowed = Array.isArray(allowedRoles) ? new Set(allowedRoles) : allowedRoles;
    if (!allowed.has(caller.role)) {
      return {
        ok: false,
        response: noStoreJson(
          { ok: false, code: "FORBIDDEN", message: "Forbidden: insufficient role permissions." },
          { status: 403 }
        ),
      };
    }
  }
  return { ok: true, caller };
}

/**
 * Rule A.3 Ownership Guard:
 * - privilege_user, administrator, super_admin: unrestricted.
 * - desk_user: may only mutate journeys assigned to them (lead_owner_id === caller.userId),
 *   or self-assign an unassigned journey (lead_owner_id === null -> caller.userId) when
 *   allowUnassignedSelfAssign is true.
 */
export function checkDeskUserTripOwnership(params: {
  caller: ResolvedStaffCaller;
  existingLeadOwnerId: string | null | undefined;
  allowUnassignedSelfAssign?: boolean;
  requestedLeadOwnerId?: string | null | undefined;
}): NextResponse | null {
  const { caller, existingLeadOwnerId, allowUnassignedSelfAssign, requestedLeadOwnerId } = params;
  if (caller.role !== "desk_user") {
    return null;
  }

  if (existingLeadOwnerId) {
    if (!caller.userId || existingLeadOwnerId !== caller.userId) {
      return noStoreJson(
        {
          ok: false,
          code: "FORBIDDEN",
          message: "Forbidden: Desk Advisors can only modify journeys assigned to them.",
        },
        { status: 403 }
      );
    }
    if (requestedLeadOwnerId !== undefined && (requestedLeadOwnerId || null) !== caller.userId) {
      return noStoreJson(
        {
          ok: false,
          code: "FORBIDDEN",
          message: "Forbidden: Desk Advisors cannot reassign an owned journey.",
        },
        { status: 403 }
      );
    }
    return null;
  }

  if (allowUnassignedSelfAssign && caller.userId && requestedLeadOwnerId === caller.userId) {
    return null;
  }

  return noStoreJson(
    {
      ok: false,
      code: "FORBIDDEN",
      message: "Forbidden: Self-assign this unassigned journey before modifying it.",
    },
    { status: 403 }
  );
}

/**
 * Fetches trip lead_owner_id and enforces Rule A.3 for desk_user callers on sub-routes.
 * Returns null when permitted, or a 401/403/404 NextResponse when blocked.
 */
export async function requireTripOwnershipForDeskUser(params: {
  projectUrl: string;
  secretKey: string;
  tripId: string;
  caller: ResolvedStaffCaller;
}): Promise<NextResponse | null> {
  const { projectUrl, secretKey, tripId, caller } = params;
  if (caller.authStatus !== 200 || !caller.email) {
    return noStoreJson(
      { ok: false, code: caller.authCode || "UNAUTHORIZED", message: "Unauthorized" },
      { status: caller.authStatus === 403 ? 403 : 401 }
    );
  }
  if (caller.role !== "desk_user") {
    return null;
  }
  const res = await fetch(
    `${projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}&select=id,lead_owner_id&limit=1`,
    { headers: getAdminHeaders(secretKey), signal: AbortSignal.timeout(5000) }
  );
  if (!res.ok) {
    return noStoreJson({ ok: false, message: "Failed to verify trip ownership." }, { status: 502 });
  }
  const rows = (await res.json()) as Array<{ id: string; lead_owner_id?: string | null }>;
  const trip = rows?.[0];
  if (!trip) {
    return noStoreJson({ ok: false, message: "Journey not found." }, { status: 404 });
  }
  return checkDeskUserTripOwnership({
    caller,
    existingLeadOwnerId: trip.lead_owner_id ?? null,
  });
}

export async function logTripEvent(params: {
  projectUrl: string;
  secretKey: string;
  tripId: string;
  actorId?: string | null;
  actorName?: string | null;
  eventType: string;
  previousState?: Record<string, any> | null;
  newState?: Record<string, any> | null;
  reasonCode?: string | null;
  comment?: string | null;
}) {
  try {
    await fetch(`${params.projectUrl}/rest/v1/workspace_trip_events`, {
      method: "POST",
      headers: getAdminHeaders(params.secretKey),
      body: JSON.stringify({
        trip_id: params.tripId,
        actor_id: params.actorId || null,
        actor_name: params.actorName || "Portal Staff",
        event_type: params.eventType,
        previous_state: params.previousState || null,
        new_state: params.newState || null,
        reason_code: params.reasonCode || null,
        comment: params.comment || null,
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.error("logTripEvent error:", err);
  }
}

export async function syncTripPaymentStatus(params: {
  projectUrl: string;
  secretKey: string;
  tripId: string;
}) {
  const headers = getAdminHeaders(params.secretKey);
  const [tripRes, payRes] = await Promise.all([
    fetch(
      `${params.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(params.tripId)}&select=id,quote_price,deal_stage,payment_status,readiness_checklist`,
      { headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${params.projectUrl}/rest/v1/workspace_trip_payments?trip_id=eq.${encodeURIComponent(params.tripId)}&select=amount_inr,verification_status`,
      { headers, signal: AbortSignal.timeout(5000) }
    ),
  ]);

  if (!tripRes.ok || !payRes.ok) return null;
  const tripRows = await tripRes.json();
  const trip = tripRows?.[0];
  if (!trip) return null;

  const payments: any[] = await payRes.json();
  const totalVerified = payments
    .filter((p) => p.verification_status === "Verified")
    .reduce((sum, p) => sum + (Number(p.amount_inr) || 0), 0);
  const quotePrice = Number(trip.quote_price || 0);
  const balanceDue = Math.max(0, quotePrice - totalVerified);

  let nextPaymentStatus = trip.payment_status;
  if (trip.deal_stage !== "Lost" && trip.deal_stage !== "Cancelled") {
    if (totalVerified <= 0) {
      nextPaymentStatus = "To Start";
    } else if (quotePrice > 0 && balanceDue <= 0) {
      nextPaymentStatus = "Won";
    } else {
      nextPaymentStatus = "In Progress";
    }
  }

  const checklist = {
    ...(trip.readiness_checklist || {}),
    payment_settled: quotePrice > 0 && balanceDue <= 0,
  };

  await fetch(
    `${params.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(params.tripId)}`,
    {
      method: "PATCH",
      headers,
      body: JSON.stringify({
        payment_status: nextPaymentStatus,
        readiness_checklist: checklist,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(5000),
    }
  );

  return { totalVerified, balanceDue, paymentStatus: nextPaymentStatus, readinessChecklist: checklist };
}
