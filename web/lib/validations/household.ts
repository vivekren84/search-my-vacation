export type HouseholdRelationship =
  | "spouse"
  | "child"
  | "parent"
  | "parent_in_law"
  | "sibling"
  | "grandparent"
  | "extended_companion";

export const RELATIONSHIP_OPTIONS: ReadonlyArray<{
  value: HouseholdRelationship;
  label: string;
}> = [
  { value: "spouse", label: "Spouse / Partner" },
  { value: "child", label: "Child" },
  { value: "parent", label: "Parent" },
  { value: "parent_in_law", label: "Parent-in-Law" },
  { value: "sibling", label: "Sibling" },
  { value: "grandparent", label: "Grandparent" },
  { value: "extended_companion", label: "Extended Family / Companion" },
];

const JUNK_NAMES = new Set(["test", "asdf", "na", "n/a", "xxx", "unknown", "none", "null"]);

export function sanitizePersonName(raw: string): string {
  return String(raw || "")
    .trim()
    .replace(/\s+/g, " ");
}

export function normalizePersonName(raw: string): string {
  return sanitizePersonName(raw).toLowerCase();
}

export function validatePersonName(
  raw: string,
  options?: { allowTestNames?: boolean }
): { ok: true; sanitized: string } | { ok: false; message: string } {
  const sanitized = sanitizePersonName(raw);
  const alphaCount = (sanitized.match(/[a-zA-Z]/g) || []).length;
  if (alphaCount < 2 || /^\d+$/.test(sanitized)) {
    return { ok: false, message: "Please enter a valid full name (at least 2 alphabetic characters)." };
  }
  if (!options?.allowTestNames && JUNK_NAMES.has(sanitized.toLowerCase())) {
    return { ok: false, message: "Please enter the traveller's real name rather than a placeholder." };
  }
  return { ok: true, sanitized };
}

export function normalizeRelationshipKey(raw: string | null | undefined): HouseholdRelationship {
  const v = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[\s/-]+/g, "_");
  if (v === "spouse" || v === "spouse_partner" || v === "partner" || v === "wife" || v === "husband") {
    return "spouse";
  }
  if (v === "child" || v === "son" || v === "daughter") return "child";
  if (v === "parent" || v === "mother" || v === "father") return "parent";
  if (v === "parent_in_law" || v === "in_law") return "parent_in_law";
  if (v === "sibling" || v === "brother" || v === "sister") return "sibling";
  if (v === "grandparent" || v === "grandfather" || v === "grandmother") return "grandparent";
  return "extended_companion";
}

export function isValidRelationshipValue(raw: string | null | undefined): boolean {
  const v = String(raw || "").trim().toLowerCase();
  return [
    "spouse",
    "spouse / partner",
    "child",
    "parent",
    "parent_in_law",
    "parent-in-law",
    "sibling",
    "grandparent",
    "extended_companion",
    "extended family / companion",
  ].includes(v);
}

export const ADULT_ONLY_RELATIONSHIPS = new Set<HouseholdRelationship>([
  "spouse",
  "parent",
  "parent_in_law",
  "grandparent",
]);

export function isMinorAgeGroupAllowed(rel: HouseholdRelationship): boolean {
  return !ADULT_ONLY_RELATIONSHIPS.has(rel);
}

export function isSeniorAgeGroupAllowed(rel: HouseholdRelationship): boolean {
  return rel !== "child";
}

export function validateRelationshipAgeGroup(
  rel: HouseholdRelationship,
  ageGroup: string | null | undefined
): { ok: true } | { ok: false; message: string } {
  if (!ageGroup) return { ok: true };
  if ((ageGroup === "Child" || ageGroup === "Infant") && !isMinorAgeGroupAllowed(rel)) {
    return {
      ok: false,
      message: `${getRelationshipLabel(rel)} cannot be listed as ${ageGroup}. Please select Adult or Senior.`,
    };
  }
  if (ageGroup === "Senior" && !isSeniorAgeGroupAllowed(rel)) {
    return {
      ok: false,
      message: "Child cannot be listed as Senior (60+ yrs). Please select Adult, Child, or Infant.",
    };
  }
  return { ok: true };
}

export function getRelationshipLabel(rel: string | null | undefined): string {
  const key = normalizeRelationshipKey(rel);
  return RELATIONSHIP_OPTIONS.find((o) => o.value === key)?.label || "Extended Family / Companion";
}

export function normalizeMobileE164(raw: string | null | undefined): string {
  if (!raw) return "";
  // Strip spaces, hyphens, parentheses, and invisible Unicode directional characters
  let cleaned = String(raw)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/[\s()-]/g, "")
    .trim();
  if (!cleaned) return "";
  if (cleaned.startsWith("00")) {
    cleaned = "+" + cleaned.slice(2);
  }
  const plus91Zero = cleaned.match(/^\+910([6-9]\d{9})$/);
  if (plus91Zero) {
    return `+91${plus91Zero[1]}`;
  }
  if (!cleaned.startsWith("+")) {
    cleaned = cleaned.replace(/^0+/, "");
    if (/^[6-9]\d{9}$/.test(cleaned)) {
      cleaned = "+91" + cleaned;
    } else if (/^\d{7,15}$/.test(cleaned)) {
      cleaned = "+" + cleaned;
    }
  }
  return cleaned;
}

export function validateMobileE164(
  raw: string | null | undefined
): { ok: true; e164: string } | { ok: false; message: string } {
  const e164 = normalizeMobileE164(raw);
  if (!e164) {
    return { ok: false, message: "Mobile number is required." };
  }
  if (e164.startsWith("+91")) {
    if (!/^\+91[6-9]\d{9}$/.test(e164)) {
      return {
        ok: false,
        message: "Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9 (e.g. +91 98401 12345).",
      };
    }
    return { ok: true, e164 };
  }
  if (!/^\+[1-9]\d{6,14}$/.test(e164)) {
    return {
      ok: false,
      message: "Enter a valid mobile number with country code (7 to 15 digits, e.g. +91 98401 12345).",
    };
  }
  return { ok: true, e164 };
}

const EMAIL_TYPO_MAP: Record<string, string> = {
  "gmial.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmai.com": "gmail.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "outlok.com": "outlook.com",
  "hotmial.com": "hotmail.com",
};

export function validateEmailWithTypoHint(
  raw: string | null | undefined
): { ok: true; email: string; typoHint?: string } | { ok: false; message: string } {
  const email = String(raw || "").trim().toLowerCase();
  if (!email) return { ok: true, email: "" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    return { ok: false, message: "Please enter a valid email address." };
  }
  const domain = email.split("@")[1] || "";
  const suggested = EMAIL_TYPO_MAP[domain];
  return {
    ok: true,
    email,
    ...(suggested ? { typoHint: `Did you mean ${email.split("@")[0]}@${suggested}?` } : {}),
  };
}

export function normalizePassportNumber(raw: string | null | undefined): string {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .trim();
}

export function validatePassportNumber(
  raw: string | null | undefined
): { ok: true; passportNumber: string } | { ok: false; message: string } {
  const normalized = normalizePassportNumber(raw);
  if (!normalized) return { ok: true, passportNumber: "" };
  if (!/^[A-Z0-9]{6,9}$/.test(normalized)) {
    return {
      ok: false,
      message: "Passport number must be 6 to 9 alphanumeric characters (A-Z, 0-9).",
    };
  }
  return { ok: true, passportNumber: normalized };
}

export function checkPassportSixMonthValidity(
  passportExpiryDate: string | null | undefined,
  travelDate: string | null | undefined
): { warning: boolean; daysRemaining: number | null; message?: string } {
  if (!passportExpiryDate || !travelDate) return { warning: false, daysRemaining: null };
  const exp = new Date(passportExpiryDate);
  const travel = new Date(travelDate);
  if (Number.isNaN(exp.getTime()) || Number.isNaN(travel.getTime())) {
    return { warning: false, daysRemaining: null };
  }
  const diffDays = Math.floor((exp.getTime() - travel.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return {
      warning: true,
      daysRemaining: diffDays,
      message: "Passport expires before travel date — renewal required.",
    };
  }
  if (diffDays < 180) {
    return {
      warning: true,
      daysRemaining: diffDays,
      message: `Passport has only ${diffDays} days validity from travel (< 6 months required for most international destinations).`,
    };
  }
  return { warning: false, daysRemaining: diffDays };
}

export function computeAgeYears(dobIso: string, referenceDateIso?: string | null): number | null {
  if (!dobIso) return null;
  const dob = new Date(dobIso);
  if (Number.isNaN(dob.getTime())) return null;
  const ref = referenceDateIso ? new Date(referenceDateIso) : new Date();
  if (Number.isNaN(ref.getTime())) return null;
  let age = ref.getUTCFullYear() - dob.getUTCFullYear();
  const m = ref.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && ref.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

export function validateDobBounds(
  dobIso: string | null | undefined
): { ok: true; dob: string | null } | { ok: false; message: string } {
  if (!dobIso || !dobIso.trim()) return { ok: true, dob: null };
  const dob = new Date(dobIso);
  if (Number.isNaN(dob.getTime())) {
    return { ok: false, message: "Please enter a valid date of birth." };
  }
  const today = new Date();
  today.setUTCHours(23, 59, 59, 999);
  if (dob > today) {
    return { ok: false, message: "Date of birth cannot be in the future." };
  }
  const age = computeAgeYears(dobIso);
  if (age !== null && age > 115) {
    return { ok: false, message: "Date of birth cannot be more than 115 years in the past." };
  }
  return { ok: true, dob: dobIso.slice(0, 10) };
}

export function validateRelationshipAgeSanity(params: {
  relationship: HouseholdRelationship;
  dob: string | null;
  primaryDob?: string | null;
  spouseDob?: string | null;
}): { ok: true; softWarning?: string } | { ok: false; message: string } {
  if (!params.dob) return { ok: true };
  const age = computeAgeYears(params.dob);
  if (age === null) return { ok: true };

  if (params.relationship === "spouse" && age < 18) {
    return { ok: false, message: "Spouse / Partner must be at least 18 years old." };
  }

  const primaryAge = params.primaryDob ? computeAgeYears(params.primaryDob) : null;
  const spouseAge = params.spouseDob ? computeAgeYears(params.spouseDob) : null;
  const anchorAge = primaryAge ?? spouseAge;

  if ((params.relationship === "parent" || params.relationship === "grandparent") && anchorAge !== null) {
    if (age <= anchorAge) {
      return {
        ok: false,
        message: `${getRelationshipLabel(params.relationship)} cannot be younger than or the same age as the primary traveller.`,
      };
    }
  }

  if (params.relationship === "child") {
    if (primaryAge !== null && age >= primaryAge) {
      return { ok: false, message: "Child cannot be older than or the same age as the primary traveller." };
    }
    if (spouseAge !== null && age >= spouseAge) {
      return { ok: false, message: "Child cannot be older than or the same age as the spouse." };
    }
    if (age >= 25) {
      return {
        ok: true,
        softWarning: `Listed as Child (Age ${age}) — please confirm or switch to Extended Family / Companion.`,
      };
    }
  }

  return { ok: true };
}

export type DeparturePaxBand = "Infant" | "Child" | "Adult" | "Senior Adult";

export function classifyPaxAtDeparture(
  dobIso: string | null | undefined,
  tripStartDateIso?: string | null
): DeparturePaxBand | null {
  if (!dobIso) return null;
  const age = computeAgeYears(dobIso, tripStartDateIso);
  if (age === null || age < 0) return null;
  if (age < 2) return "Infant";
  if (age <= 11) return "Child";
  if (age <= 59) return "Adult";
  return "Senior Adult";
}

export interface ExistingHouseholdMember {
  id: string;
  fullName: string;
  relationship: string;
  dob?: string | null;
  passportNumber?: string | null;
  isActive?: boolean;
  isPrimarySelf?: boolean;
}

export function validateHouseholdMemberInput(params: {
  editingId?: string | null;
  fullName: string;
  relationship: string;
  ageGroup?: string | null;
  dob?: string | null;
  mobile?: string | null;
  email?: string | null;
  passportNumber?: string | null;
  primaryName?: string | null;
  primaryDob?: string | null;
  existingMembers: ExistingHouseholdMember[];
  allowTestNames?: boolean;
}):
  | {
      ok: true;
      sanitizedName: string;
      relationshipKey: HouseholdRelationship;
      dob: string | null;
      mobileE164: string | null;
      email: string | null;
      passportNumber: string | null;
      softWarnings: string[];
    }
  | { ok: false; status: number; message: string } {
  const nameCheck = validatePersonName(params.fullName, { allowTestNames: params.allowTestNames });
  if (!nameCheck.ok) {
    return { ok: false, status: 400, message: nameCheck.message };
  }

  if (!isValidRelationshipValue(params.relationship)) {
    return {
      ok: false,
      status: 400,
      message: "Please select a valid relationship from the list.",
    };
  }
  const relKey = normalizeRelationshipKey(params.relationship);

  const ageGroupCheck = validateRelationshipAgeGroup(relKey, params.ageGroup);
  if (!ageGroupCheck.ok) {
    return { ok: false, status: 400, message: ageGroupCheck.message };
  }

  const activeOthers = params.existingMembers.filter(
    (m) => m.isActive !== false && !m.isPrimarySelf && m.id !== params.editingId
  );

  // R162-01: No self-addition
  const normInputName = normalizePersonName(nameCheck.sanitized);
  if (params.primaryName && normInputName === normalizePersonName(params.primaryName)) {
    return {
      ok: false,
      status: 409,
      message: "You are already the primary account holder; add only other family members or co-travellers.",
    };
  }

  // R162-01: Max 1 active Spouse / Partner
  if (relKey === "spouse") {
    const existingSpouse = activeOthers.find((m) => normalizeRelationshipKey(m.relationship) === "spouse");
    if (existingSpouse) {
      return {
        ok: false,
        status: 409,
        message: "Spouse / Partner already added — edit existing entry to update.",
      };
    }
  }

  // R162-01: No duplicate names across relationships in the same household
  const dupName = activeOthers.find((m) => normalizePersonName(m.fullName) === normInputName);
  if (dupName) {
    return {
      ok: false,
      status: 409,
      message: `'${nameCheck.sanitized}' is already listed as ${getRelationshipLabel(dupName.relationship)}. Edit that entry instead, or include a full surname/initial if this is a different person.`,
    };
  }

  // R162-02: DOB bounds & relationship-age sanity
  const dobCheck = validateDobBounds(params.dob);
  if (!dobCheck.ok) {
    return { ok: false, status: 400, message: dobCheck.message };
  }
  const spouseMember = activeOthers.find((m) => normalizeRelationshipKey(m.relationship) === "spouse");
  const ageCheck = validateRelationshipAgeSanity({
    relationship: relKey,
    dob: dobCheck.dob,
    primaryDob: params.primaryDob,
    spouseDob: spouseMember?.dob || null,
  });
  if (!ageCheck.ok) {
    return { ok: false, status: 400, message: ageCheck.message };
  }

  // R162-03: Optional mobile & email on family members (never forced!)
  let mobileE164: string | null = null;
  if (params.mobile && params.mobile.trim()) {
    const mobCheck = validateMobileE164(params.mobile);
    if (!mobCheck.ok) {
      return { ok: false, status: 400, message: mobCheck.message };
    }
    mobileE164 = mobCheck.e164;
  }

  const emailCheck = validateEmailWithTypoHint(params.email);
  if (!emailCheck.ok) {
    return { ok: false, status: 400, message: emailCheck.message };
  }

  // R162-04: Passport format & household uniqueness
  const passCheck = validatePassportNumber(params.passportNumber);
  if (!passCheck.ok) {
    return { ok: false, status: 400, message: passCheck.message };
  }
  if (passCheck.passportNumber) {
    const dupPass = activeOthers.find(
      (m) =>
        m.passportNumber &&
        normalizePassportNumber(m.passportNumber) === passCheck.passportNumber
    );
    if (dupPass) {
      return {
        ok: false,
        status: 409,
        message: `Passport number ${passCheck.passportNumber} is already assigned to ${dupPass.fullName} in this household.`,
      };
    }
  }

  const softWarnings: string[] = [];
  if (ageCheck.softWarning) softWarnings.push(ageCheck.softWarning);
  if (emailCheck.typoHint) softWarnings.push(emailCheck.typoHint);

  if (relKey === "parent" || relKey === "parent_in_law") {
    const sameRelCount = activeOthers.filter((m) => normalizeRelationshipKey(m.relationship) === relKey).length;
    if (sameRelCount >= 2) {
      softWarnings.push(
        `You already have ${sameRelCount} ${getRelationshipLabel(relKey)} entries — please verify this is not a duplicate.`
      );
    }
  }

  return {
    ok: true,
    sanitizedName: nameCheck.sanitized,
    relationshipKey: relKey,
    dob: dobCheck.dob,
    mobileE164,
    email: emailCheck.email || null,
    passportNumber: passCheck.passportNumber || null,
    softWarnings,
  };
}
