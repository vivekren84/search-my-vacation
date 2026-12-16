export type CustomerAuthProvider = "password_otp" | "google";

export type CustomerOtpPurpose = "register" | "login" | "forgot_password" | "complete_mobile";

export type CustomerOtpChannel = "sms" | "email";

export interface CustomerAccountRecord {
  id: string;
  fullName: string;
  email: string;
  mobileE164: string | null;
  mobileVerifiedAt: string | null;
  emailVerifiedAt: string | null;
  authProvider: CustomerAuthProvider;
  profileCompleted: boolean;
  crmCustomerCode: string | null;
  lastSeenAt: string;
  lastDraftRoute: string | null;
  dateOfBirth?: string | null;
  gender?: string | null;
  cityOfResidence?: string | null;
  stateOfResidence?: string | null;
  preferredDepartureCity?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type StayCategoryOption =
  | "Budget / Value Stays"
  | "3-Star Comfort"
  | "4-Star Premier"
  | "5-Star Signature"
  | "Boutique / Heritage Retreats";

export interface CustomerFamilyPreferences {
  customerId: string;
  defaultPartyType: "Family" | "Couple" | "Solo" | "Friends" | "Multi-Gen";
  adultsCount: number;
  childrenCount: number;
  seniorsCount: number;
  dietaryNotes: string;
  mobilityAccessibilityNotes: string;
  comfortTier: "Boutique Essential" | "Curated Comfort" | "Signature Retreat";
  preferredStayCategory: StayCategoryOption;
  pacePreference: "Unhurried" | "Balanced" | "Active";
  consentPersonalization: boolean;
  updatedAt: string;
}

export interface UnifiedAuthResolution {
  kind: "staff" | "customer" | "inactive_staff" | "not_found";
  redirectTo: string;
  requiresPasswordChange?: boolean;
  needsMobileVerification?: boolean;
  staff?: {
    userId: string;
    fullName: string;
    email: string;
    role: string;
    phoneE164?: string;
  };
  customer?: CustomerAccountRecord;
}
