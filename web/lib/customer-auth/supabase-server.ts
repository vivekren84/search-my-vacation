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
    dateOfBirth: row.date_of_birth ? String(row.date_of_birth) : null,
    gender: row.gender ? String(row.gender) : null,
    cityOfResidence: row.city_of_residence ? String(row.city_of_residence) : null,
    stateOfResidence: row.state_of_residence ? String(row.state_of_residence) : null,
    preferredDepartureCity: row.preferred_departure_city ? String(row.preferred_departure_city) : null,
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

  const createdAccount = mapCustomerRow(insertedRows[0]);
  await syncCustomerAccountToWorkspaceMaster({
    accountId: createdAccount.id,
    fullName: createdAccount.fullName,
    email: createdAccount.email,
    mobileE164: createdAccount.mobileE164,
    authProvider: createdAccount.authProvider,
  }).catch(() => {});

  return { ok: true, account: createdAccount };
}

function normalizeCompanionName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

const VALID_COMPANION_RELATIONSHIPS = new Set([
  "spouse",
  "child",
  "parent",
  "parent_in_law",
  "sibling",
  "grandparent",
  "extended_companion",
]);

/**
 * Non-destructively reconciles active household companions between
 * customer_family_members (website) and workspace_client_companions (CRM)
 * while strictly honoring R1.6.2/R1.6.3 partial unique indexes (max 1 active
 * spouse, unique normalized active name, unique active passport, no self-add).
 */
async function reconcileHouseholdCompanions(params: {
  projectUrl: string;
  headers: Record<string, string>;
  accountId: string;
  workspaceCustomerId: string;
  primaryName?: string | null;
}): Promise<void> {
  const { projectUrl, headers, accountId, workspaceCustomerId, primaryName } = params;
  try {
    const [famRes, crmRes] = await Promise.all([
      fetch(
        `${projectUrl}/rest/v1/customer_family_members?customer_id=eq.${encodeURIComponent(accountId)}&is_active=eq.true&select=id,full_name,relationship,dob,mobile_e164,email,dietary_override,mobility_notes,passport_number,passport_expiry_date`,
        { method: "GET", headers, signal: AbortSignal.timeout(5000) }
      ),
      fetch(
        `${projectUrl}/rest/v1/workspace_client_companions?client_id=eq.${encodeURIComponent(workspaceCustomerId)}&is_active=eq.true&select=id,full_name,relationship,dob,mobile_e164,email,dietary_override,mobility_notes,passport_number,passport_expiry_date`,
        { method: "GET", headers, signal: AbortSignal.timeout(5000) }
      ),
    ]);
    if (!famRes.ok || !crmRes.ok) return;

    type CompanionRow = {
      id: string;
      full_name: string;
      relationship: string;
      dob?: string | null;
      mobile_e164?: string | null;
      email?: string | null;
      dietary_override?: string | null;
      mobility_notes?: string | null;
      passport_number?: string | null;
      passport_expiry_date?: string | null;
    };

    const famRows = (await famRes.json()) as CompanionRow[];
    const crmRows = (await crmRes.json()) as CompanionRow[];
    const primaryNorm = primaryName ? normalizeCompanionName(primaryName) : "";

    // 1. Push missing website family members -> CRM workspace_client_companions
    const crmNames = new Set(crmRows.map((r) => normalizeCompanionName(r.full_name)));
    let crmHasSpouse = crmRows.some((r) => r.relationship === "spouse");
    const crmPassports = new Set(
      crmRows.map((r) => r.passport_number?.trim().toUpperCase()).filter(Boolean) as string[]
    );

    for (const f of famRows) {
      const norm = normalizeCompanionName(f.full_name);
      if (!norm || norm === primaryNorm || crmNames.has(norm)) continue;
      const rel = VALID_COMPANION_RELATIONSHIPS.has(f.relationship) ? f.relationship : "extended_companion";
      if (rel === "spouse" && crmHasSpouse) continue;
      const pp = f.passport_number?.trim().toUpperCase() || null;
      if (pp && crmPassports.has(pp)) continue;

      const ins = await fetch(`${projectUrl}/rest/v1/workspace_client_companions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          client_id: workspaceCustomerId,
          full_name: f.full_name.trim(),
          relationship: rel,
          dob: f.dob || null,
          mobile_e164: f.mobile_e164 || null,
          email: f.email || null,
          dietary_override: f.dietary_override || null,
          mobility_notes: f.mobility_notes || null,
          passport_number: pp,
          passport_expiry_date: f.passport_expiry_date || null,
          is_active: true,
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);

      if (ins?.ok) {
        crmNames.add(norm);
        if (rel === "spouse") crmHasSpouse = true;
        if (pp) crmPassports.add(pp);
      }
    }

    // 2. Push missing CRM companions -> website customer_family_members
    const famNames = new Set(famRows.map((r) => normalizeCompanionName(r.full_name)));
    let famHasSpouse = famRows.some((r) => r.relationship === "spouse");
    const famPassports = new Set(
      famRows.map((r) => r.passport_number?.trim().toUpperCase()).filter(Boolean) as string[]
    );

    for (const c of crmRows) {
      const norm = normalizeCompanionName(c.full_name);
      if (!norm || norm === primaryNorm || famNames.has(norm)) continue;
      const rel = VALID_COMPANION_RELATIONSHIPS.has(c.relationship) ? c.relationship : "extended_companion";
      if (rel === "spouse" && famHasSpouse) continue;
      const pp = c.passport_number?.trim().toUpperCase() || null;
      if (pp && famPassports.has(pp)) continue;

      const ins = await fetch(`${projectUrl}/rest/v1/customer_family_members`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          customer_id: accountId,
          full_name: c.full_name.trim(),
          relationship: rel,
          dob: c.dob || null,
          mobile_e164: c.mobile_e164 || null,
          email: c.email || null,
          dietary_override: c.dietary_override || null,
          mobility_notes: c.mobility_notes || null,
          passport_number: pp,
          passport_expiry_date: c.passport_expiry_date || null,
          is_active: true,
        }),
        signal: AbortSignal.timeout(4000),
      }).catch(() => null);

      if (ins?.ok) {
        famNames.add(norm);
        if (rel === "spouse") famHasSpouse = true;
        if (pp) famPassports.add(pp);
      }
    }
  } catch {
    // Non-blocking companion reconciliation
  }
}

/**
 * Ensures any customer_accounts record (Google Sign-In, email/OTP signup, or mobile completion)
 * links cleanly to an existing CUST-XXXXX row in workspace_customers via auth_user_id, E.164 mobile,
 * or email without creating duplicates or overwriting advisor notes, and reconciles R1.6.2 companions.
 */
export async function syncCustomerAccountToWorkspaceMaster(params: {
  accountId: string;
  fullName: string;
  email: string;
  mobileE164?: string | null;
  authProvider?: string | null;
}): Promise<void> {
  const config = getSupabaseAdminConfig();
  if (!config) return;
  const headers = adminHeaders(config.secretKey);
  const email = normalizeEmail(params.email);
  const mobile = params.mobileE164?.trim() || null;
  const mobileDigits = mobile ? mobile.replace(/\D/g, "").slice(-10) : "";

  try {
    // 1. Check if already present in workspace_customers by auth_user_id, mobile (primary/secondary), or email
    const filters: string[] = [`auth_user_id.eq.${encodeURIComponent(params.accountId)}`];
    if (mobileDigits.length >= 7) {
      filters.push(`primary_mobile.ilike.*${mobileDigits}`);
      filters.push(`secondary_mobile.ilike.*${mobileDigits}`);
    }
    if (email) filters.push(`primary_email.ilike.${encodeURIComponent(email)}`);

    const existingRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_customers?or=(${filters.join(",")})&select=id,customer_code,auth_user_id,primary_mobile,primary_email,primary_name&order=created_at.asc&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    if (existingRes.ok) {
      const existing = (await existingRes.json()) as Array<{
        id: string;
        customer_code?: string | null;
        auth_user_id?: string | null;
        primary_mobile?: string | null;
        primary_email?: string | null;
        primary_name?: string | null;
      }>;
      if (existing.length > 0) {
        const match = existing[0];
        const patch: Record<string, unknown> = {};
        if (!match.auth_user_id) {
          patch.auth_user_id = params.accountId;
        }
        if (!match.primary_mobile && mobile) {
          patch.primary_mobile = mobile;
          patch.needs_contact_enrichment = false;
        }
        if (!match.primary_email && email) {
          patch.primary_email = email;
        }
        if (Object.keys(patch).length > 0) {
          patch.updated_at = new Date().toISOString();
          await fetch(
            `${config.projectUrl}/rest/v1/workspace_customers?id=eq.${encodeURIComponent(match.id)}`,
            { method: "PATCH", headers, body: JSON.stringify(patch), signal: AbortSignal.timeout(4000) }
          ).catch(() => {});
        }
        if (match.customer_code) {
          await fetch(
            `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(params.accountId)}`,
            {
              method: "PATCH",
              headers,
              body: JSON.stringify({ crm_customer_code: match.customer_code, updated_at: new Date().toISOString() }),
              signal: AbortSignal.timeout(4000),
            }
          ).catch(() => {});
        }
        await reconcileHouseholdCompanions({
          projectUrl: config.projectUrl,
          headers,
          accountId: params.accountId,
          workspaceCustomerId: match.id,
          primaryName: match.primary_name || params.fullName,
        });
        return;
      }
    }

    // 2. Insert new CUST-XXXXX master row
    const insertRes = await fetch(`${config.projectUrl}/rest/v1/workspace_customers`, {
      method: "POST",
      headers: { ...headers, Prefer: "return=representation" },
      body: JSON.stringify({
        auth_user_id: params.accountId,
        primary_name: params.fullName.trim() || email.split("@")[0] || "Portal Traveller",
        primary_mobile: mobile,
        primary_email: email || null,
        zoho_synced: false,
        needs_contact_enrichment: !mobile,
        metadata: {
          source: params.authProvider === "google" ? "google_oauth" : "customer_portal",
          customer_account_id: params.accountId,
        },
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (insertRes.ok) {
      const created = (await insertRes.json()) as Array<{ id: string; customer_code?: string | null; primary_name?: string | null }>;
      if (created[0]?.customer_code) {
        await fetch(
          `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(params.accountId)}`,
          {
            method: "PATCH",
            headers,
            body: JSON.stringify({ crm_customer_code: created[0].customer_code, updated_at: new Date().toISOString() }),
            signal: AbortSignal.timeout(4000),
          }
        ).catch(() => {});
      }
      if (created[0]?.id) {
        await reconcileHouseholdCompanions({
          projectUrl: config.projectUrl,
          headers,
          accountId: params.accountId,
          workspaceCustomerId: created[0].id,
          primaryName: created[0].primary_name || params.fullName,
        });
      }
    }
  } catch {
    // Non-blocking sync
  }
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
      const existingAcc = mapCustomerRow(rows[0]);
      await syncCustomerAccountToWorkspaceMaster({
        accountId: existingAcc.id,
        fullName: existingAcc.fullName,
        email: existingAcc.email,
        mobileE164: existingAcc.mobileE164,
        authProvider: existingAcc.authProvider,
      }).catch(() => {});
      return existingAcc;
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
  const createdAcc = inserted.length > 0 ? mapCustomerRow(inserted[0]) : null;
  if (createdAcc) {
    await syncCustomerAccountToWorkspaceMaster({
      accountId: createdAcc.id,
      fullName: createdAcc.fullName,
      email: createdAcc.email,
      mobileE164: createdAcc.mobileE164,
      authProvider: createdAcc.authProvider,
    }).catch(() => {});
  }
  return createdAcc;
}

export async function verifyCustomerPasswordInSupabase(email: string, password: string): Promise<boolean> {
  const res = await verifySupabaseUserPassword(email, password);
  return res.success;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findSupabaseAuthUserByEmail(
  projectUrl: string,
  secretKey: string,
  email: string
): Promise<{ id: string; user_metadata?: Record<string, unknown> } | null> {
  const normalized = email.trim().toLowerCase();
  const headers = adminHeaders(secretKey);

  // Paginate up to 10 pages (2000 users) so we never miss a user beyond page 1
  for (let page = 1; page <= 10; page += 1) {
    const res = await fetch(`${projectUrl}/auth/v1/admin/users?page=${page}&per_page=200`, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return null;
    const data = (await res.json().catch(() => ({}))) as {
      users?: Array<{ id: string; email?: string; user_metadata?: Record<string, unknown> }>;
    };
    const users = data.users || [];
    const match = users.find((u) => u.email?.trim().toLowerCase() === normalized);
    if (match) return match;
    if (users.length < 200) break;
  }
  return null;
}

function formatSupabasePasswordError(errJson: Record<string, unknown>, status: number): { message: string; status: number } {
  const rawMsg =
    (typeof errJson.msg === "string" && errJson.msg) ||
    (typeof errJson.message === "string" && errJson.message) ||
    (typeof errJson.error_description === "string" && errJson.error_description) ||
    "";

  const weakReasons = Array.isArray((errJson.weak_password as Record<string, unknown> | undefined)?.reasons)
    ? ((errJson.weak_password as Record<string, unknown>).reasons as string[])
    : [];

  if (weakReasons.includes("pwned") || /leaked|compromised|pwned/i.test(rawMsg)) {
    return {
      message: "This password has appeared in a known data breach and cannot be used. Please choose a different, stronger password.",
      status: 400,
    };
  }
  if (weakReasons.includes("characters") || weakReasons.includes("length") || /password.*should|at least|characters|weak/i.test(rawMsg)) {
    return {
      message: rawMsg || "Password does not meet security requirements. Use at least 8 characters with a mix of letters, numbers, and symbols.",
      status: 400,
    };
  }
  if (rawMsg) {
    return { message: rawMsg, status: status >= 400 && status < 500 ? status : 400 };
  }
  return { message: "Failed to update password.", status: 500 };
}

export async function updateAuthUserPasswordWithReason(params: {
  userId?: string | null;
  email?: string | null;
  newPassword: string;
  isStaff?: boolean;
}): Promise<{ ok: boolean; message?: string; status?: number }> {
  const config = getSupabaseAdminConfig();
  if (!config) return { ok: false, message: "Database not configured.", status: 500 };

  let targetUserId = params.userId && UUID_REGEX.test(params.userId.trim()) ? params.userId.trim() : null;
  let existingMeta: Record<string, unknown> | undefined;

  if (!targetUserId && params.email) {
    const found = await findSupabaseAuthUserByEmail(config.projectUrl, config.secretKey, params.email);
    if (found) {
      targetUserId = found.id;
      existingMeta = found.user_metadata;
    }
  }

  if (!targetUserId) {
    return { ok: false, message: "Account not found in authentication service.", status: 404 };
  }

  const buildPayload = (meta?: Record<string, unknown>) =>
    params.isStaff
      ? {
          password: params.newPassword,
          user_metadata: {
            ...(meta || {}),
            requires_password_change: false,
          },
        }
      : { password: params.newPassword };

  let res = await fetch(`${config.projectUrl}/auth/v1/admin/users/${encodeURIComponent(targetUserId)}`, {
    method: "PUT",
    headers: adminHeaders(config.secretKey),
    body: JSON.stringify(buildPayload(existingMeta)),
    signal: AbortSignal.timeout(6000),
  });

  // Fallback by email if customer_accounts.id did not match auth.users.id directly
  if (res.status === 404 && params.email) {
    const found = await findSupabaseAuthUserByEmail(config.projectUrl, config.secretKey, params.email);
    if (found && found.id !== targetUserId) {
      targetUserId = found.id;
      res = await fetch(`${config.projectUrl}/auth/v1/admin/users/${encodeURIComponent(targetUserId)}`, {
        method: "PUT",
        headers: adminHeaders(config.secretKey),
        body: JSON.stringify(buildPayload(found.user_metadata)),
        signal: AbortSignal.timeout(6000),
      });
    }
  }

  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const formatted = formatSupabasePasswordError(errJson, res.status);
    return { ok: false, message: formatted.message, status: formatted.status };
  }

  if (params.isStaff) {
    await fetch(`${config.projectUrl}/rest/v1/workspace_users?user_id=eq.${encodeURIComponent(targetUserId)}`, {
      method: "PATCH",
      headers: adminHeaders(config.secretKey),
      body: JSON.stringify({ updated_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(6000),
    }).catch(() => {});
  }

  return { ok: true };
}

export async function updateCustomerPasswordInSupabase(customerId: string, newPassword: string): Promise<boolean> {
  const result = await updateAuthUserPasswordWithReason({ userId: customerId, newPassword });
  return result.ok;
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
  consume?: boolean;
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

  if (params.consume !== false) {
    await fetch(`${config.projectUrl}/rest/v1/customer_auth_otps?id=eq.${latest.id}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ verified_at: new Date().toISOString() }),
    }).catch(() => {});
  }
  return true;
}

export async function consumeCustomerOtpInSupabase(params: {
  channel: CustomerOtpChannel;
  target: string;
  purpose: CustomerOtpPurpose;
  code: string;
}): Promise<void> {
  await verifyCustomerOtpInSupabase({ ...params, consume: true });
}
