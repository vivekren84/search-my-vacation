import crypto from "crypto";
import { cookies } from "next/headers";
import {
  getSupabaseAdminConfig,
  getSupabaseStaffUserByEmailOrPhone,
  verifySupabaseUserPassword,
} from "@/lib/supabase/admin";
import { findStaffByEmailOrPhone } from "@/app/api/portal/auth/otp/store";
import {
  hashOtpCode,
  isValidEmail,
  normalizeEmail,
  normalizeMobileE164,
  type StaffLookupCandidate,
} from "./service";
import type {
  CustomerAccountRecord,
  CustomerFamilyPreferences,
  CustomerOtpChannel,
  CustomerOtpPurpose,
} from "./types";

export const CUSTOMER_SESSION_COOKIE = "smv_customer_session";

interface CustomerSessionCookiePayload {
  customerId: string;
  email: string;
  fullName: string;
  exp: number;
}

function getSessionSecret(): string {
  return (
    process.env.CUSTOMER_SESSION_SECRET?.trim() ||
    process.env.SUPABASE_SECRET_KEY?.trim() ||
    "smv-r16-dev-customer-session-secret"
  );
}

export function signCustomerSessionToken(payload: Omit<CustomerSessionCookiePayload, "exp">): string {
  const full: CustomerSessionCookiePayload = {
    ...payload,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000, // 30 days
  };
  const encoded = Buffer.from(JSON.stringify(full), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyCustomerSessionToken(token: string | undefined): CustomerSessionCookiePayload | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac("sha256", getSessionSecret()).update(encoded).digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as CustomerSessionCookiePayload;
    if (!parsed.customerId || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getAuthenticatedCustomerFromCookies(): Promise<CustomerSessionCookiePayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(CUSTOMER_SESSION_COOKIE)?.value;
  return verifyCustomerSessionToken(token);
}

function mapCustomerRow(row: Record<string, unknown>): CustomerAccountRecord {
  return {
    id: String(row.id),
    fullName: String(row.full_name ?? ""),
    email: String(row.email ?? ""),
    mobileE164: row.mobile_e164 ? String(row.mobile_e164) : null,
    mobileVerifiedAt: row.mobile_verified_at ? String(row.mobile_verified_at) : null,
    emailVerifiedAt: row.email_verified_at ? String(row.email_verified_at) : null,
    authProvider: (row.auth_provider === "google" ? "google" : "password_otp"),
    profileCompleted: Boolean(row.profile_completed),
    crmCustomerCode: row.crm_customer_code ? String(row.crm_customer_code) : null,
    lastSeenAt: String(row.last_seen_at ?? new Date().toISOString()),
    lastDraftRoute: row.last_draft_route ? String(row.last_draft_route) : null,
    createdAt: String(row.created_at ?? new Date().toISOString()),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function mapPrefsRow(row: Record<string, unknown>): CustomerFamilyPreferences {
  return {
    customerId: String(row.customer_id),
    defaultPartyType: (row.default_party_type as CustomerFamilyPreferences["defaultPartyType"]) || "Family",
    adultsCount: Number(row.adults_count ?? 2),
    childrenCount: Number(row.children_count ?? 0),
    seniorsCount: Number(row.seniors_count ?? 0),
    dietaryNotes: String(row.dietary_notes ?? ""),
    mobilityAccessibilityNotes: String(row.mobility_accessibility_notes ?? ""),
    comfortTier: (row.comfort_tier as CustomerFamilyPreferences["comfortTier"]) || "Curated Comfort",
    preferredStayCategory:
      (row.preferred_stay_category as CustomerFamilyPreferences["preferredStayCategory"]) ||
      "4-Star Premier",
    pacePreference: (row.pace_preference as CustomerFamilyPreferences["pacePreference"]) || "Balanced",
    consentPersonalization: Boolean(row.consent_personalization),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function adminHeaders(secretKey: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
  };
}

export async function lookupStaffCandidate(identifier: string): Promise<StaffLookupCandidate | null> {
  const local = findStaffByEmailOrPhone(identifier);
  if (local) {
    return {
      userId: local.email,
      fullName: local.fullName,
      email: local.email,
      role: local.role,
      phoneE164: local.phoneE164,
      status: local.status,
      deactivatedAt: local.deactivatedAt,
      requiresPasswordChange: local.requiresPasswordChange,
    };
  }
  const dbStaff = await getSupabaseStaffUserByEmailOrPhone(identifier);
  if (!dbStaff) return null;
  return {
    userId: dbStaff.email,
    fullName: dbStaff.fullName,
    email: dbStaff.email,
    role: dbStaff.role,
    phoneE164: dbStaff.phoneE164,
    status: dbStaff.status,
    deactivatedAt: dbStaff.deactivatedAt,
    requiresPasswordChange: dbStaff.requiresPasswordChange,
  };
}

export async function getCustomerAccountByEmailOrMobile(identifier: string): Promise<CustomerAccountRecord | null> {
  const config = getSupabaseAdminConfig();
  if (!config) return null;

  const trimmed = identifier.trim();
  const normalizedEmail = isValidEmail(trimmed) ? normalizeEmail(trimmed) : null;
  const normalizedMobile = normalizeMobileE164(trimmed);
  if (!normalizedEmail && !normalizedMobile) return null;

  const filter = normalizedEmail
    ? `email=eq.${encodeURIComponent(normalizedEmail)}`
    : `mobile_e164=eq.${encodeURIComponent(normalizedMobile!)}`;

  const res = await fetch(`${config.projectUrl}/rest/v1/customer_accounts?${filter}&limit=1`, {
    method: "GET",
    headers: adminHeaders(config.secretKey),
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as Record<string, unknown>[];
  return rows.length > 0 ? mapCustomerRow(rows[0]) : null;
}

export async function getCustomerWithPreferencesById(customerId: string): Promise<{
  account: CustomerAccountRecord;
  preferences: CustomerFamilyPreferences;
} | null> {
  const config = getSupabaseAdminConfig();
  if (!config) return null;

  const [accRes, prefRes] = await Promise.all([
    fetch(`${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(customerId)}&limit=1`, {
      method: "GET",
      headers: adminHeaders(config.secretKey),
      signal: AbortSignal.timeout(6000),
    }),
    fetch(`${config.projectUrl}/rest/v1/customer_family_preferences?customer_id=eq.${encodeURIComponent(customerId)}&limit=1`, {
      method: "GET",
      headers: adminHeaders(config.secretKey),
      signal: AbortSignal.timeout(6000),
    }),
  ]);

  if (!accRes.ok) return null;
  const accRows = (await accRes.json()) as Record<string, unknown>[];
  if (accRows.length === 0) return null;
  const account = mapCustomerRow(accRows[0]);

  let preferences: CustomerFamilyPreferences = {
    customerId: account.id,
    defaultPartyType: "Family",
    adultsCount: 2,
    childrenCount: 0,
    seniorsCount: 0,
    dietaryNotes: "",
    mobilityAccessibilityNotes: "",
    comfortTier: "Curated Comfort",
    preferredStayCategory: "4-Star Premier",
    pacePreference: "Balanced",
    consentPersonalization: false,
    updatedAt: account.updatedAt,
  };

  if (prefRes.ok) {
    const prefRows = (await prefRes.json()) as Record<string, unknown>[];
    if (prefRows.length > 0) {
      preferences = mapPrefsRow(prefRows[0]);
    }
  }

  return { account, preferences };
}

export async function createCustomerAccountInSupabase(params: {
  fullName: string;
  email: string;
  mobileE164: string;
  password: string;
}): Promise<{ ok: true; account: CustomerAccountRecord } | { ok: false; message: string; status: number }> {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return { ok: false, message: "Database is not configured.", status: 500 };
  }

  const email = normalizeEmail(params.email);
  const headers = adminHeaders(config.secretKey);

  // Create GoTrue auth user
  const createRes = await fetch(`${config.projectUrl}/auth/v1/admin/users`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      email,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        full_name: params.fullName.trim(),
        mobile_e164: params.mobileE164,
        account_type: "customer",
      },
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (!createRes.ok) {
    const errBody = await createRes.json().catch(() => ({}));
    const msg = String(errBody.msg || errBody.message || "Unable to create customer account.");
    const isDup = msg.toLowerCase().includes("already") || createRes.status === 422;
    return {
      ok: false,
      message: isDup ? "An account with this email already exists. Please sign in instead." : msg,
      status: isDup ? 409 : 400,
    };
  }

  const authUser = (await createRes.json()) as { id: string };
  const now = new Date().toISOString();

  const insertAccRes = await fetch(`${config.projectUrl}/rest/v1/customer_accounts`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({
      id: authUser.id,
      full_name: params.fullName.trim(),
      email,
      mobile_e164: params.mobileE164,
      mobile_verified_at: now,
      email_verified_at: now,
      auth_provider: "password_otp",
      profile_completed: true,
      last_seen_at: now,
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (!insertAccRes.ok) {
    // Clean up auth user on profile insert conflict
    await fetch(`${config.projectUrl}/auth/v1/admin/users/${authUser.id}`, {
      method: "DELETE",
      headers,
    }).catch(() => {});
    return {
      ok: false,
      message: "This mobile number or email is already registered. Please sign in instead.",
      status: 409,
    };
  }

  const insertedRows = (await insertAccRes.json()) as Record<string, unknown>[];
  await fetch(`${config.projectUrl}/rest/v1/customer_family_preferences`, {
    method: "POST",
    headers,
    body: JSON.stringify({ customer_id: authUser.id }),
  }).catch(() => {});

  return { ok: true, account: mapCustomerRow(insertedRows[0]) };
}

export async function upsertGoogleCustomerAccount(params: {
  authUserId: string;
  email: string;
  fullName: string;
}): Promise<CustomerAccountRecord | null> {
  const config = getSupabaseAdminConfig();
  if (!config) return null;
  const headers = adminHeaders(config.secretKey);
  const email = normalizeEmail(params.email);

  const existingRes = await fetch(
    `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(params.authUserId)}&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(6000) }
  );
  if (existingRes.ok) {
    const rows = (await existingRes.json()) as Record<string, unknown>[];
    if (rows.length > 0) {
      await fetch(`${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(params.authUserId)}`, {
        method: "PATCH",
        headers,
        body: JSON.stringify({ last_seen_at: new Date().toISOString() }),
      }).catch(() => {});
      return mapCustomerRow(rows[0]);
    }
  }

  const now = new Date().toISOString();
  const insertRes = await fetch(`${config.projectUrl}/rest/v1/customer_accounts`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify({
      id: params.authUserId,
      full_name: params.fullName.trim() || email.split("@")[0],
      email,
      mobile_e164: null,
      email_verified_at: now,
      auth_provider: "google",
      profile_completed: false,
      last_seen_at: now,
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!insertRes.ok) return null;
  const inserted = (await insertRes.json()) as Record<string, unknown>[];
  await fetch(`${config.projectUrl}/rest/v1/customer_family_preferences`, {
    method: "POST",
    headers,
    body: JSON.stringify({ customer_id: params.authUserId }),
  }).catch(() => {});
  return inserted.length > 0 ? mapCustomerRow(inserted[0]) : null;
}

export async function verifyCustomerPasswordInSupabase(email: string, password: string): Promise<boolean> {
  const res = await verifySupabaseUserPassword(email, password);
  return res.success;
}

export async function updateCustomerPasswordInSupabase(customerId: string, newPassword: string): Promise<boolean> {
  const config = getSupabaseAdminConfig();
  if (!config) return false;
  const res = await fetch(`${config.projectUrl}/auth/v1/admin/users/${encodeURIComponent(customerId)}`, {
    method: "PUT",
    headers: adminHeaders(config.secretKey),
    body: JSON.stringify({ password: newPassword }),
    signal: AbortSignal.timeout(6000),
  });
  return res.ok;
}

export async function dispatchCustomerOtp(params: {
  channel: CustomerOtpChannel;
  target: string;
  purpose: CustomerOtpPurpose;
}): Promise<{ ok: boolean; message: string; previewOtp?: string }> {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return { ok: false, message: "Database not configured for OTP." };
  }

  const normalizedTarget =
    params.channel === "email"
      ? normalizeEmail(params.target)
      : normalizeMobileE164(params.target);
  if (!normalizedTarget) {
    return { ok: false, message: "Invalid email or E.164 mobile number." };
  }

  const smsApiKey = (process.env.SMS_PROVIDER_API_KEY || process.env.MSG91_AUTH_KEY)?.trim();
  const smsTemplateId = (process.env.SMS_PROVIDER_TEMPLATE_ID || process.env.MSG91_OTP_TEMPLATE_ID)?.trim();
  const isPreviewSmsMock =
    params.channel === "sms" &&
    !smsApiKey &&
    (process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV !== "production");

  const code = isPreviewSmsMock
    ? "123456"
    : Math.floor(100000 + Math.random() * 900000).toString();
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const insertRes = await fetch(`${config.projectUrl}/rest/v1/customer_auth_otps`, {
    method: "POST",
    headers: adminHeaders(config.secretKey),
    body: JSON.stringify({
      channel: params.channel,
      target: normalizedTarget,
      purpose: params.purpose,
      code_hash: hashOtpCode(code, normalizedTarget),
      expires_at: expiresAt,
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (!insertRes.ok) {
    return { ok: false, message: "Could not create OTP challenge." };
  }

  // Send via Email (Resend) or SMS (MSG91)
  if (params.channel === "email") {
    const resendApiKey = process.env.RESEND_API_KEY;
    const fromEmail = process.env.JOURNEY_LEAD_FROM_EMAIL || "bookings@searchmyvacation.com";
    if (resendApiKey) {
      await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `Search My Vacation <${fromEmail}>`,
          to: [normalizedTarget],
          subject: `Search My Vacation — Verification Code: ${code}`,
          html: `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;background:#FFFDFC;color:#2A211C;border:1px solid #E5E7EB;border-radius:12px;"><h2 style="margin:0 0 12px;color:#280336;">Search My Vacation</h2><p>Your one-time verification code is:</p><p style="font-size:28px;font-weight:700;letter-spacing:6px;color:#F36523;margin:16px 0;">${code}</p><p style="font-size:13px;color:#4B5563;">This code expires in 10 minutes. If you did not request it, you can safely ignore this email.</p></div>`,
        }),
      }).catch(() => {});
    }
  } else if (smsApiKey && smsTemplateId) {
    const phoneDigits = normalizedTarget.replace(/^\+/, "");
    await fetch("https://control.msg91.com/api/v5/otp", {
      method: "POST",
      headers: {
        authkey: smsApiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        template_id: smsTemplateId,
        mobile: phoneDigits,
        otp: code,
      }),
    }).catch(() => {});
  }

  return {
    ok: true,
    message: isPreviewSmsMock
      ? `Pre-Prod QA Mode: Use verification code ${code} (live SMS disabled in Pre-Prod).`
      : "Verification code sent.",
    ...(isPreviewSmsMock ? { previewOtp: code } : {}),
  };
}

export async function verifyCustomerOtpInSupabase(params: {
  channel: CustomerOtpChannel;
  target: string;
  purpose: CustomerOtpPurpose;
  code: string;
}): Promise<boolean> {
  const config = getSupabaseAdminConfig();
  if (!config) return false;

  const normalizedTarget =
    params.channel === "email"
      ? normalizeEmail(params.target)
      : normalizeMobileE164(params.target);
  if (!normalizedTarget) return false;

  const headers = adminHeaders(config.secretKey);
  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_auth_otps?channel=eq.${params.channel}&target=eq.${encodeURIComponent(
      normalizedTarget
    )}&purpose=eq.${params.purpose}&verified_at=is.null&order=created_at.desc&limit=1`,
    { method: "GET", headers, signal: AbortSignal.timeout(6000) }
  );
  if (!res.ok) return false;
  const rows = (await res.json()) as Array<{ id: string; code_hash: string; expires_at: string; attempts: number }>;
  if (rows.length === 0) return false;

  const latest = rows[0];
  if (new Date(latest.expires_at).getTime() < Date.now() || latest.attempts >= 5) {
    return false;
  }

  const expectedHash = hashOtpCode(params.code.trim(), normalizedTarget);
  if (latest.code_hash !== expectedHash) {
    await fetch(`${config.projectUrl}/rest/v1/customer_auth_otps?id=eq.${latest.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ attempts: latest.attempts + 1 }),
    }).catch(() => {});
    return false;
  }

  await fetch(`${config.projectUrl}/rest/v1/customer_auth_otps?id=eq.${latest.id}`, {
    method: "PATCH",
    headers,
    body: JSON.stringify({ verified_at: new Date().toISOString() }),
  }).catch(() => {});
  return true;
}
