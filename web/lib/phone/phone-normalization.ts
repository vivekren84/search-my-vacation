/**
 * Centralized Mobile Number Normalization & Parsing Utility (Release 1.4 — TD-03)
 *
 * Single shared source of truth for:
 * 1. E.164 normalization for Supabase storage and OTP provider delivery
 * 2. 10-digit national number extraction and sanitization
 * 3. Mobile capability validation (rejecting fixed-lines/landlines via libphonenumber-js/max)
 * 4. Masked UI formatting for traveller reassurance (+91 98765 ••210)
 * 5. PII-safe diagnostic log masking (+91 ****** 10)
 */

import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";

export const DEFAULT_PHONE_COUNTRY: CountryCode = "IN";

export interface ParsedMobilePhone {
  e164: string;
  nationalNumber: string;
  country: CountryCode;
  countryCallingCode: string;
}

/**
 * Strips all non-digit characters from a phone number string.
 */
export function normalizeNationalDigits(value: string): string {
  if (typeof value !== "string") return "";
  return value.replace(/\D/g, "");
}

/**
 * Pre-normalizes formatting characters and Indian (+91) trunk prefixes (0 / 91 / +910)
 * while leaving non-Indian international (+) numbers untouched.
 */
export function preNormalizePhoneInput(
  raw: string,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): string {
  if (typeof raw !== "string") return "";
  let cleaned = raw
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .trim()
    .replace(/[\s()-]/g, "");
  if (!cleaned) return "";
  if (cleaned.startsWith("00")) {
    cleaned = `+${cleaned.slice(2)}`;
  }
  const plus91Zero = cleaned.match(/^\+910([6-9]\d{9})$/);
  if (plus91Zero) return `+91${plus91Zero[1]}`;

  if (defaultCountry === "IN" && !cleaned.startsWith("+")) {
    const leadingZero = cleaned.match(/^0([6-9]\d{9})$/);
    if (leadingZero) return `+91${leadingZero[1]}`;
    const leading91 = cleaned.match(/^91([6-9]\d{9})$/);
    if (leading91) return `+91${leading91[1]}`;
  }
  return cleaned;
}

/**
 * Comprehensive parser for mobile numbers using libphonenumber-js/max.
 * Validates structural validity AND verifies the number is mobile-capable
 * (rejects fixed-line/landline numbers which cannot receive OTP SMS).
 */
export function parseMobileNumber(
  value: string,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): ParsedMobilePhone | null {
  if (typeof value !== "string" || value.trim().length === 0) return null;
  const preNormalized = preNormalizePhoneInput(value, defaultCountry);
  const parsed = parsePhoneNumberFromString(preNormalized, defaultCountry);

  if (!parsed || !parsed.isValid()) return null;

  const type = parsed.getType();
  // Ensure the phone is mobile-capable
  if (type !== "MOBILE" && type !== "FIXED_LINE_OR_MOBILE") {
    return null;
  }

  return {
    e164: parsed.number,
    nationalNumber: parsed.nationalNumber,
    country: (parsed.country as CountryCode) || defaultCountry,
    countryCallingCode: parsed.countryCallingCode,
  };
}

/**
 * Country-code-aware mobile validator with explicit landline guidance.
 */
export function validateCountryAwareMobile(
  raw: string | null | undefined,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): { ok: true; e164: string; country: CountryCode } | { ok: false; message: string; isLandline?: boolean } {
  if (!raw || !String(raw).trim()) {
    return { ok: false, message: "Mobile number is required." };
  }
  const preNormalized = preNormalizePhoneInput(String(raw), defaultCountry);
  const parsed = parsePhoneNumberFromString(preNormalized, defaultCountry);

  if (parsed && parsed.isValid()) {
    const type = parsed.getType();
    if (parsed.country === "IN" && !/^\+91[6-9]\d{9}$/.test(parsed.number)) {
      return {
        ok: false,
        isLandline: true,
        message: "Indian mobile numbers must start with 6, 7, 8, or 9. Use the Secondary / Landline field below for fixed-line numbers.",
      };
    }
    if (type !== "MOBILE" && type !== "FIXED_LINE_OR_MOBILE") {
      return {
        ok: false,
        isLandline: type === "FIXED_LINE",
        message:
          parsed.country === "IN"
            ? "Indian mobile numbers must start with 6, 7, 8, or 9. Use the Secondary / Landline field below for fixed-line numbers."
            : "Fixed-line / landline numbers cannot receive SMS OTPs. Use the Secondary / Landline field below.",
      };
    }
    return {
      ok: true,
      e164: parsed.number,
      country: (parsed.country as CountryCode) || defaultCountry,
    };
  }

  if (
    defaultCountry === "IN" &&
    (/^\+?91?0?[2-5]\d{9}$/.test(preNormalized) || /^0?[2-5]\d{9}$/.test(preNormalized))
  ) {
    return {
      ok: false,
      isLandline: true,
      message: "Indian mobile numbers must start with 6, 7, 8, or 9. Use the Secondary / Landline field below for fixed-line numbers.",
    };
  }

  return {
    ok: false,
    message: "Enter a valid mobile number with country code (e.g. +91 98401 12345, +1 415 555 2671, +44 7911 123456).",
  };
}

/**
 * Validates secondary/alternate contact numbers (permits both mobiles and landlines).
 */
export function validateSecondaryPhone(
  raw: string | null | undefined,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): { ok: true; e164: string } | { ok: false; message: string } {
  if (!raw || !String(raw).trim()) {
    return { ok: true, e164: "" };
  }
  const preNormalized = preNormalizePhoneInput(String(raw), defaultCountry);
  const parsed = parsePhoneNumberFromString(preNormalized, defaultCountry);
  if (!parsed || !parsed.isValid()) {
    return {
      ok: false,
      message: "Enter a valid secondary mobile or landline number with country/STD code.",
    };
  }
  return { ok: true, e164: parsed.number };
}

/**
 * Checks whether a phone number represents a valid, mobile-capable number.
 */
export function isValidMobileNumber(
  value: string,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): boolean {
  return parseMobileNumber(value, defaultCountry) !== null;
}

/**
 * Converts any valid mobile number string to strict canonical E.164 format.
 * Returns null if the number is invalid or cannot receive SMS.
 */
export function normalizeE164(
  value: string,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): string | null {
  const parsed = parseMobileNumber(value, defaultCountry);
  return parsed ? parsed.e164 : null;
}

/**
 * Masks a mobile number for traveller-facing UI display (DEC-R1.2-017 / WS5-02 §2):
 * E.g. "+91 98765 ••210" (country code + leading 5 digits + last 3 digits visible).
 */
export function maskPhoneForDisplay(
  rawMobile: string,
  defaultCountry: CountryCode = DEFAULT_PHONE_COUNTRY,
): string {
  if (typeof rawMobile !== "string") return "your number";

  const parsed = parseMobileNumber(rawMobile, defaultCountry);
  const nationalDigits = parsed ? parsed.nationalNumber : rawMobile.replace(/\D/g, "");
  const countryCode = parsed ? parsed.countryCallingCode : "91";

  if (nationalDigits.length !== 10) return "your number";

  const leading = nationalDigits.slice(0, 5);
  const last3 = nationalDigits.slice(-3);
  const maskedCount = Math.max(nationalDigits.length - leading.length - last3.length, 0);

  return `+${countryCode} ${leading} ${"•".repeat(maskedCount)}${last3}`;
}

/**
 * Masks a mobile number for diagnostic logging (PII protection - TD-08):
 * E.g. "+919876543210" -> "+91 ****** 10" or "9876543210" -> "****** 10"
 */
export function maskPhoneForDiagnostics(value: unknown): string {
  if (typeof value !== "string" || value.trim().length === 0) return "[empty]";
  const trimmed = value.trim();

  if (trimmed.startsWith("+91") && trimmed.length >= 5) {
    return `+91 ****** ${trimmed.slice(-2)}`;
  }
  if (trimmed.startsWith("+") && trimmed.length >= 6) {
    const match = trimmed.match(/^(\+\d{1,3})/);
    const prefix = match ? match[1] : "+";
    return `${prefix} ****** ${trimmed.slice(-2)}`;
  }
  if (trimmed.length >= 6) {
    return `****** ${trimmed.slice(-2)}`;
  }

  return "******";
}
