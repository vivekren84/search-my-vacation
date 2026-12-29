export type StaffRole = "super_admin" | "administrator" | "privilege_user" | "desk_user";

export const STAFF_ROLES: readonly StaffRole[] = [
  "super_admin",
  "administrator",
  "privilege_user",
  "desk_user",
] as const;

export const DIRECT_FINANCIAL_ROLES_LIST: readonly StaffRole[] = [
  "super_admin",
  "administrator",
  "privilege_user",
] as const;

export const ADMIN_ONLY_ROLES_LIST: readonly StaffRole[] = [
  "super_admin",
  "administrator",
] as const;

export const GOLDEN_HORIZON_COLORS = {
  saffronOrange: "#F36523",
  amberGold: "#F5951C",
  warmCream: "#FAF7F1",
  espressoBrown: "#2A211C",
  sandBorder: "#E4D2B5",
  ochreText: "#5B3712",
} as const;

export const ANDROID_PUSH_CHANNELS = {
  URGENT_TRAVEL: "urgent_travel_v1",
  STANDARD_OPS: "standard_ops_v1",
} as const;

export type DevicePlatform = "android" | "ios" | "web";
export type MobileDevicePlatform = "android" | "ios";

export interface MobileDeviceMetadata {
  deviceInstallId: string;
  platform: DevicePlatform;
  deviceModel?: string;
  osVersion?: string;
  appVersion?: string;
}

export interface StaffAuthSessionResponse {
  ok: boolean;
  requiresPasswordChange?: boolean;
  accessToken?: string | null;
  refreshToken?: string | null;
  expiresIn?: number;
  sessionId?: string | null;
  deviceId?: string | null;
  staff?: {
    userId?: string | null;
    fullName: string;
    email: string;
    role: StaffRole | string;
    phoneE164?: string;
  };
}

export interface StaffLoginRequest {
  identifier: string;
  password: string;
  device?: Partial<MobileDeviceMetadata>;
}

export interface StaffOtpVerifyRequest {
  identifier: string;
  code: string;
  device?: Partial<MobileDeviceMetadata>;
}

export interface StaffRefreshRequest {
  refreshToken?: string;
  device?: Partial<MobileDeviceMetadata>;
}
