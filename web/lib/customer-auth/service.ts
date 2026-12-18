import crypto from "crypto";
import { globalMockCustomerOtpDispatcher } from "./test-doubles";
import type {
  CustomerAccountRecord,
  CustomerFamilyPreferences,
  CustomerOtpChannel,
  CustomerOtpPurpose,
  UnifiedAuthResolution,
} from "./types";

const E164_REGEX = /^\+[1-9]\d{6,14}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(normalizeEmail(email));
}

export function normalizeMobileE164(raw: string): string | null {
  const cleaned = raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim()
    .replace(/[\s()-]/g, "");
  if (!cleaned) return null;
  // R1712-05: Normalize Indian (+91) numbers with trunk 0 or 91 prefix
  const plus91Zero = cleaned.match(/^\+910([6-9]\d{9})$/);
  if (plus91Zero) return `+91${plus91Zero[1]}`;
  const leadingZero = cleaned.match(/^0([6-9]\d{9})$/);
  if (leadingZero) return `+91${leadingZero[1]}`;
  const leading91 = cleaned.match(/^91([6-9]\d{9})$/);
  if (leading91) return `+91${leading91[1]}`;
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (E164_REGEX.test(cleaned)) return cleaned;
  return null;
}

export function hashOtpCode(code: string, target: string): string {
  return crypto.createHash("sha256").update(`${target}:${code}`).digest("hex");
}

export interface StaffLookupCandidate {
  userId: string;
  fullName: string;
  email: string;
  role: string;
  phoneE164?: string;
  status?: string;
  deactivatedAt?: string | null;
  requiresPasswordChange?: boolean;
}

/**
 * Resolve Google OAuth login against Staff (workspace_users) first, then Customer (customer_accounts).
 * - Active invited staff -> /portal/dashboard
 * - Inactive/deactivated staff -> blocked
 * - Otherwise -> customer (first-time Google user gets needsMobileVerification = true per AUTH-02)
 */
export function resolveOAuthRoleRouting(params: {
  email: string;
  staffCandidate: StaffLookupCandidate | null;
  customerCandidate: CustomerAccountRecord | null;
}): UnifiedAuthResolution {
  const { staffCandidate, customerCandidate } = params;

  if (staffCandidate) {
    if (staffCandidate.status === "Inactive" || staffCandidate.deactivatedAt) {
      return {
        kind: "inactive_staff",
        redirectTo: "/login",
      };
    }
    return {
      kind: "staff",
      redirectTo: "/portal/dashboard",
      requiresPasswordChange: Boolean(staffCandidate.requiresPasswordChange),
      staff: {
        userId: staffCandidate.userId,
        fullName: staffCandidate.fullName,
        email: staffCandidate.email,
        role: staffCandidate.role,
        phoneE164: staffCandidate.phoneE164,
      },
    };
  }

  if (customerCandidate) {
    const needsMobileVerification = !customerCandidate.mobileE164 || !customerCandidate.profileCompleted;
    return {
      kind: "customer",
      redirectTo: "/",
      needsMobileVerification,
      customer: customerCandidate,
    };
  }

  return {
    kind: "customer",
    redirectTo: "/",
    needsMobileVerification: true,
  };
}

/**
 * In-memory deterministic Customer Auth & Profile store for test-harness verification (TDD).
 */
class InMemoryCustomerAuthStore {
  private customersById = new Map<string, CustomerAccountRecord>();
  private prefsByCustomerId = new Map<string, CustomerFamilyPreferences>();
  private passwordsByCustomerId = new Map<string, string>();
  private otpStore = new Map<string, { hash: string; expiresAt: number; purpose: CustomerOtpPurpose }>();

  reset(): void {
    this.customersById.clear();
    this.prefsByCustomerId.clear();
    this.passwordsByCustomerId.clear();
    this.otpStore.clear();
    globalMockCustomerOtpDispatcher.clear();
  }

  requestOtp(params: {
    channel: CustomerOtpChannel;
    target: string;
    purpose: CustomerOtpPurpose;
  }): { code: string } {
    const normalizedTarget =
      params.channel === "email"
        ? normalizeEmail(params.target)
        : normalizeMobileE164(params.target) || "";

    if (!normalizedTarget) {
      throw new Error("invalid_otp_target");
    }

    const code = "482910";
    const key = `${params.channel}:${normalizedTarget}:${params.purpose}`;
    this.otpStore.set(key, {
      hash: hashOtpCode(code, normalizedTarget),
      expiresAt: Date.now() + 10 * 60 * 1000,
      purpose: params.purpose,
    });

    globalMockCustomerOtpDispatcher.dispatch({
      channel: params.channel,
      target: normalizedTarget,
      purpose: params.purpose,
      code,
      timestamp: new Date().toISOString(),
    });

    return { code };
  }

  verifyOtp(params: {
    channel: CustomerOtpChannel;
    target: string;
    purpose: CustomerOtpPurpose;
    code: string;
  }): boolean {
    const normalizedTarget =
      params.channel === "email"
        ? normalizeEmail(params.target)
        : normalizeMobileE164(params.target) || "";
    const key = `${params.channel}:${normalizedTarget}:${params.purpose}`;
    const entry = this.otpStore.get(key);
    if (!entry || entry.expiresAt < Date.now()) return false;
    const valid = entry.hash === hashOtpCode(params.code.trim(), normalizedTarget);
    if (valid) this.otpStore.delete(key);
    return valid;
  }

  registerCustomer(params: {
    fullName: string;
    email: string;
    mobileRaw: string;
    password: string;
    staffLookup?: (identifier: string) => StaffLookupCandidate | null;
  }): CustomerAccountRecord {
    const email = normalizeEmail(params.email);
    const mobileE164 = normalizeMobileE164(params.mobileRaw);

    if (!params.fullName.trim()) throw new Error("full_name_required");
    if (!isValidEmail(email)) throw new Error("invalid_email");
    if (!mobileE164) throw new Error("mandatory_e164_mobile_required");
    if (!params.password || params.password.length < 8) throw new Error("password_too_short");

    // BOUND-01: Do not allow public signup with an existing invited staff email/mobile
    if (params.staffLookup && (params.staffLookup(email) || params.staffLookup(mobileE164))) {
      throw new Error("staff_account_use_sign_in");
    }

    for (const existing of this.customersById.values()) {
      if (existing.email === email || existing.mobileE164 === mobileE164) {
        throw new Error("customer_already_exists");
      }
    }

    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const record: CustomerAccountRecord = {
      id,
      fullName: params.fullName.trim(),
      email,
      mobileE164,
      mobileVerifiedAt: now,
      emailVerifiedAt: now,
      authProvider: "password_otp",
      profileCompleted: true,
      crmCustomerCode: null,
      lastSeenAt: now,
      lastDraftRoute: null,
      createdAt: now,
      updatedAt: now,
    };
    this.customersById.set(id, record);
    this.passwordsByCustomerId.set(id, params.password);
    this.prefsByCustomerId.set(id, {
      customerId: id,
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
      updatedAt: now,
    });
    return record;
  }

  completeGoogleOAuthCustomer(params: {
    email: string;
    fullName: string;
    staffCandidate: StaffLookupCandidate | null;
  }): UnifiedAuthResolution {
    const email = normalizeEmail(params.email);
    const existing = this.findByEmailOrMobile(email);
    const resolution = resolveOAuthRoleRouting({
      email,
      staffCandidate: params.staffCandidate,
      customerCandidate: existing,
    });

    if (resolution.kind === "customer" && !existing) {
      const now = new Date().toISOString();
      const id = crypto.randomUUID();
      const created: CustomerAccountRecord = {
        id,
        fullName: params.fullName.trim() || email.split("@")[0],
        email,
        mobileE164: null,
        mobileVerifiedAt: null,
        emailVerifiedAt: now,
        authProvider: "google",
        profileCompleted: false,
        crmCustomerCode: null,
        lastSeenAt: now,
        lastDraftRoute: null,
        createdAt: now,
        updatedAt: now,
      };
      this.customersById.set(id, created);
      resolution.customer = created;
    }

    return resolution;
  }

  completeMobileForGoogleCustomer(params: {
    customerId: string;
    mobileRaw: string;
    otpCode: string;
  }): CustomerAccountRecord {
    const customer = this.customersById.get(params.customerId);
    if (!customer) throw new Error("customer_not_found");
    const mobileE164 = normalizeMobileE164(params.mobileRaw);
    if (!mobileE164) throw new Error("mandatory_e164_mobile_required");
    const verified = this.verifyOtp({
      channel: "sms",
      target: mobileE164,
      purpose: "complete_mobile",
      code: params.otpCode,
    });
    if (!verified) throw new Error("invalid_or_expired_otp");

    const now = new Date().toISOString();
    const updated: CustomerAccountRecord = {
      ...customer,
      mobileE164,
      mobileVerifiedAt: now,
      profileCompleted: true,
      updatedAt: now,
    };
    this.customersById.set(customer.id, updated);
    return updated;
  }

  findByEmailOrMobile(identifier: string): CustomerAccountRecord | null {
    const trimmed = identifier.trim();
    const email = normalizeEmail(trimmed);
    const mobile = normalizeMobileE164(trimmed);
    for (const c of this.customersById.values()) {
      if (c.email === email || (mobile && c.mobileE164 === mobile)) {
        return c;
      }
    }
    return null;
  }

  verifyPassword(customerId: string, password: string): boolean {
    return this.passwordsByCustomerId.get(customerId) === password;
  }

  resetPassword(identifier: string, newPassword: string): boolean {
    const c = this.findByEmailOrMobile(identifier);
    if (!c || newPassword.length < 8) return false;
    this.passwordsByCustomerId.set(c.id, newPassword);
    return true;
  }

  updatePreferences(
    customerId: string,
    patch: Partial<Omit<CustomerFamilyPreferences, "customerId" | "updatedAt">>
  ): CustomerFamilyPreferences {
    const existing = this.prefsByCustomerId.get(customerId);
    if (!existing) throw new Error("customer_not_found");
    const updated: CustomerFamilyPreferences = {
      ...existing,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    this.prefsByCustomerId.set(customerId, updated);
    return updated;
  }

  deleteCustomer(customerId: string): boolean {
    this.prefsByCustomerId.delete(customerId);
    this.passwordsByCustomerId.delete(customerId);
    return this.customersById.delete(customerId);
  }
}

export const customerAuthTestStore = new InMemoryCustomerAuthStore();
