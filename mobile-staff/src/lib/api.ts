import Constants from "expo-constants";
import type {
  MobileDeviceMetadata,
  StaffAuthSessionResponse,
  StaffLoginRequest,
  StaffOtpVerifyRequest,
  StaffRefreshRequest,
} from "@smv/shared/constants";

export function getApiBaseUrl(): string {
  const fromExtra = Constants.expoConfig?.extra?.apiBaseUrl;
  const fromEnv = process.env.EXPO_PUBLIC_API_BASE_URL;
  const raw = (typeof fromExtra === "string" && fromExtra.trim()) || fromEnv?.trim() || "";
  return raw.replace(/\/+$/, "");
}

export interface ApiErrorPayload {
  ok?: boolean;
  code?: string;
  message?: string;
}

export class SmvApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export interface TokenStoreAdapter {
  getAccessToken: () => Promise<string | null>;
  getRefreshToken: () => Promise<string | null>;
  onRefreshed: (session: StaffAuthSessionResponse) => Promise<void>;
  onSessionRevoked: (reason?: string) => Promise<void>;
}

let tokenAdapter: TokenStoreAdapter | null = null;
let refreshPromise: Promise<string | null> | null = null;

export function configureApiTokenAdapter(adapter: TokenStoreAdapter) {
  tokenAdapter = adapter;
}

async function rawFetch<T>(
  path: string,
  init: RequestInit = {},
  accessToken?: string | null
): Promise<{ status: number; data: T & ApiErrorPayload }> {
  const baseUrl = getApiBaseUrl();
  if (!baseUrl) {
    throw new SmvApiError("EXPO_PUBLIC_API_BASE_URL is not configured.", 500, "MISSING_BASE_URL");
  }

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(init.headers as Record<string, string> | undefined),
  };

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers,
  });

  const data = (await res.json().catch(() => ({}))) as T & ApiErrorPayload;
  return { status: res.status, data };
}

async function attemptTokenRefresh(device?: Partial<MobileDeviceMetadata>): Promise<string | null> {
  if (!tokenAdapter) return null;
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const refreshToken = await tokenAdapter.getRefreshToken();
      if (!refreshToken) return null;

      const body: StaffRefreshRequest = { refreshToken, ...(device ? { device } : {}) };
      const { status, data } = await rawFetch<StaffAuthSessionResponse>(
        "/api/portal/auth/refresh",
        { method: "POST", body: JSON.stringify(body) }
      );

      if (status === 200 && data.ok && data.accessToken) {
        await tokenAdapter.onRefreshed(data);
        return data.accessToken;
      }

      if (status === 401 || status === 403) {
        await tokenAdapter.onSessionRevoked(data.code || data.message || "SESSION_EXPIRED");
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function authedFetch<T>(
  path: string,
  init: RequestInit = {},
  device?: Partial<MobileDeviceMetadata>
): Promise<T> {
  const token = tokenAdapter ? await tokenAdapter.getAccessToken() : null;
  const first = await rawFetch<T>(path, init, token);

  if (first.status >= 200 && first.status < 300) {
    return first.data;
  }

  if (first.status === 401) {
    if (first.data.code === "DEVICE_REVOKED" || first.data.code === "SESSION_EXPIRED_DAILY") {
      await tokenAdapter?.onSessionRevoked(first.data.code);
      throw new SmvApiError(
        first.data.message || "Session ended. Please sign in again.",
        401,
        first.data.code
      );
    }

    const nextToken = await attemptTokenRefresh(device);
    if (nextToken) {
      const retry = await rawFetch<T>(path, init, nextToken);
      if (retry.status >= 200 && retry.status < 300) {
        return retry.data;
      }
      throw new SmvApiError(
        retry.data.message || "Request failed after token refresh.",
        retry.status,
        retry.data.code
      );
    }
  }

  throw new SmvApiError(
    first.data.message || `Request failed (${first.status})`,
    first.status,
    first.data.code
  );
}

// === Auth Endpoints ===
export async function apiLoginWithPassword(payload: StaffLoginRequest): Promise<StaffAuthSessionResponse> {
  const { status, data } = await rawFetch<StaffAuthSessionResponse>("/api/portal/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (status >= 400 || !data.ok) {
    throw new SmvApiError(data.message || "Sign in failed.", status, data.code);
  }
  return data;
}

export async function apiSendOtp(payload: { identifier: string; channel: "sms" | "email" }) {
  const { status, data } = await rawFetch<{ ok: boolean; destination?: string; message?: string }>(
    "/api/portal/auth/otp/send",
    { method: "POST", body: JSON.stringify(payload) }
  );
  if (status >= 400 || !data.ok) {
    throw new SmvApiError(data.message || "Failed to send verification code.", status, data.code);
  }
  return data;
}

export async function apiVerifyOtp(payload: StaffOtpVerifyRequest): Promise<StaffAuthSessionResponse> {
  const { status, data } = await rawFetch<StaffAuthSessionResponse>("/api/portal/auth/otp/verify", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (status >= 400 || !data.ok) {
    throw new SmvApiError(data.message || "Verification failed.", status, data.code);
  }
  return data;
}

export async function apiGoogleMobileSignIn(payload: {
  idToken: string;
  nonce?: string;
  device: Partial<MobileDeviceMetadata>;
}): Promise<StaffAuthSessionResponse> {
  const { status, data } = await rawFetch<StaffAuthSessionResponse>("/api/portal/auth/google/mobile", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (status >= 400 || !data.ok) {
    throw new SmvApiError(data.message || "Google sign-in failed.", status, data.code);
  }
  return data;
}

export async function apiRefreshSession(
  refreshToken: string,
  device?: Partial<MobileDeviceMetadata>
): Promise<StaffAuthSessionResponse> {
  const body: StaffRefreshRequest = { refreshToken, ...(device ? { device } : {}) };
  const { status, data } = await rawFetch<StaffAuthSessionResponse>("/api/portal/auth/refresh", {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (status >= 400 || !data.ok) {
    throw new SmvApiError(
      data.message || "Session expired. Please sign in again.",
      status,
      data.code
    );
  }
  return data;
}

export async function apiLogout() {
  return authedFetch<{ ok: boolean; message?: string }>("/api/portal/auth/logout", {
    method: "POST",
  });
}

// === Push Token Endpoints ===
export async function apiRegisterPushToken(payload: {
  expoPushToken: string;
  platform: "android" | "ios";
}) {
  return authedFetch<{ ok: boolean }>("/api/portal/mobile/push-token", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function apiDeactivatePushToken(expoPushToken?: string) {
  return authedFetch<{ ok: boolean }>("/api/portal/mobile/push-token", {
    method: "DELETE",
    body: JSON.stringify(expoPushToken ? { expoPushToken } : {}),
  });
}

// === Trips & Tasks ===
export interface TripListItem {
  id: string;
  dealReferenceId: string;
  dealChannel: string;
  tripScope: string;
  customerName: string;
  leadOwnerId: string | null;
  leadOwnerName: string;
  destination: string;
  startDate: string | null;
  endDate: string | null;
  durationLabel: string;
  dealStage: string;
  paymentStatus: string;
  tripStatus: string;
  quotePrice: number;
  actualCost: number | null;
  profit: number | null;
  balanceDue: number;
  bookingProbability: number;
  isArchived?: boolean;
  isFinancialRestricted: boolean;
}

export async function apiFetchTrips() {
  return authedFetch<{ ok: boolean; trips: TripListItem[] }>("/api/portal/crm/trips");
}

export async function apiFetchTripDetail(id: string) {
  return authedFetch<{
    ok: boolean;
    trip: Record<string, unknown>;
    customer: Record<string, unknown> | null;
    events: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
    bookings: Array<Record<string, unknown>>;
  }>(`/api/portal/crm/trips/${encodeURIComponent(id)}`);
}

export interface TaskInboxItem {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  tripId: string | null;
  dealReferenceId: string | null;
  customerName: string;
  dueDate: string;
  bucket: "overdue" | "today" | "next_7_days" | "upcoming";
}

export async function apiFetchTaskInbox(scope: "mine" | "team" = "mine") {
  return authedFetch<{
    ok: boolean;
    canViewTeam: boolean;
    tasks: TaskInboxItem[];
    counts: { total: number; overdue: number; today: number; next7Days: number };
  }>(`/api/portal/crm/task-inbox?scope=${scope}`);
}

// === Admin Devices (super_admin only) ===
export interface AdminDeviceItem {
  id: string;
  user_id: string;
  platform: string;
  device_model: string | null;
  os_version: string | null;
  app_version: string | null;
  last_active_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  staffName: string;
  staffRole: string;
}

export async function apiFetchAdminDevices() {
  return authedFetch<{
    ok: boolean;
    currentDeviceId: string | null;
    devices: AdminDeviceItem[];
  }>("/api/portal/admin/devices");
}

export async function apiRevokeAdminDevice(deviceId: string) {
  return authedFetch<{ ok: boolean; message?: string }>(
    `/api/portal/admin/devices/${encodeURIComponent(deviceId)}/revoke`,
    { method: "POST" }
  );
}

export async function apiClearRevokedDevices() {
  return authedFetch<{ ok: boolean; deletedCount?: number; message?: string }>(
    "/api/portal/admin/devices",
    { method: "DELETE" }
  );
}

// === Action Reminders & Moderation ===
export interface DuePlacardReminderItem {
  tripId: string;
  dealReferenceId: string;
  customerName: string;
  destination: string;
  startDate: string;
  dealStage: string;
  leadOwnerName: string;
  snoozeCount: number;
  lastSnoozedBy: string | null;
}

export interface DueDepartureReminderItem {
  tripId: string;
  dealReferenceId: string;
  customerName: string;
  destination: string;
  startDate: string;
  endDate: string;
  dealStage: string;
  leadOwnerName: string;
  snoozeCount: number;
  lastSnoozedBy: string | null;
}

export interface QuoteAlertItem {
  alertKey: string;
  kind: "quote_45d" | "zero_cost" | "prob_unset";
  tripId: string;
  dealReferenceId: string;
  customerName: string;
  destination: string;
  targetDateIso: string | null;
  isTentativeMonth: boolean;
  quotePrice: number;
  actualCost: number;
  bookingProbability: number;
  leadOwnerName: string;
}

export interface PendingTestimonialItem {
  id: string;
  source: "google_business" | "google_form" | "manual";
  author_name: string;
  rating: number;
  review_text: string;
  published_text: string;
  destination_or_trip?: string | null;
  status: "pending" | "approved" | "rejected";
  created_at: string;
}

export async function apiFetchPlacardReminders() {
  return authedFetch<{ ok: boolean; reminders: DuePlacardReminderItem[] }>(
    "/api/portal/crm/trips/placard-reminders"
  );
}

export async function apiActionPlacardReminder(
  tripId: string,
  action: "sent" | "snooze" | "na" | "reset"
) {
  return authedFetch<{ ok: boolean; message?: string }>(
    "/api/portal/crm/trips/placard-reminders",
    { method: "POST", body: JSON.stringify({ tripId, action }) }
  );
}

export async function apiFetchDepartureReminders() {
  return authedFetch<{ ok: boolean; reminders: DueDepartureReminderItem[] }>(
    "/api/portal/crm/trips/departure-reminders"
  );
}

export async function apiActionDepartureReminder(
  tripId: string,
  action: "departed" | "snooze" | "reset"
) {
  return authedFetch<{ ok: boolean; message?: string }>(
    "/api/portal/crm/trips/departure-reminders",
    { method: "POST", body: JSON.stringify({ tripId, action }) }
  );
}

export async function apiFetchQuoteAlerts() {
  return authedFetch<{ ok: boolean; alerts: QuoteAlertItem[] }>(
    "/api/portal/crm/trips/quote-alerts"
  );
}

export async function apiActionQuoteAlert(payload: {
  tripId: string;
  action:
    | "snooze_45d"
    | "done_45d"
    | "mark_lost"
    | "snooze_zero_cost"
    | "ack_prob_unset"
    | "set_probability";
  confirmedBooking?: boolean;
  bookingProbability?: number;
}) {
  return authedFetch<{ ok: boolean; message?: string }>(
    "/api/portal/crm/trips/quote-alerts",
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export async function apiFetchPendingTestimonials() {
  return authedFetch<{ testimonials: PendingTestimonialItem[]; pendingCount: number }>(
    "/api/portal/testimonials?status=pending"
  );
}

export async function apiModerateTestimonial(payload: {
  id: string;
  status: "approved" | "rejected";
  published_text?: string;
  destination_or_trip?: string | null;
}) {
  return authedFetch<{ ok: boolean; testimonial?: PendingTestimonialItem }>(
    "/api/portal/testimonials",
    { method: "PATCH", body: JSON.stringify(payload) }
  );
}

// === Batch 2C: Trip Mutations & Task Actions ===
export async function apiCreateTrip(payload: {
  primaryName?: string;
  primaryMobile?: string;
  primaryEmail?: string;
  destination: string;
  tripScope?: "Domestic" | "International";
  dealChannel?: "DIRECT" | "VENDOR";
  durationLabel?: string;
  notes?: string;
}) {
  return authedFetch<{ ok: boolean; trip?: Record<string, unknown>; message?: string }>(
    "/api/portal/crm/trips",
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export async function apiPatchTrip(payload: {
  id: string;
  dealStage?: string;
  tripStatus?: string;
  bookingProbability?: number;
  leadOwnerId?: string | null;
  notes?: string;
}) {
  return authedFetch<{ ok: boolean; trip?: Record<string, unknown>; message?: string }>(
    "/api/portal/crm/trips",
    { method: "PATCH", body: JSON.stringify(payload) }
  );
}

export async function apiAddTripBooking(
  tripId: string,
  payload: {
    bookingType?: string;
    clientFacingTitle: string;
    internalVendorDmc?: string;
    confirmationRef?: string;
    bookingStatus?: string;
    operationalNotes?: string;
  }
) {
  return authedFetch<{ ok: boolean; booking?: Record<string, unknown>; message?: string }>(
    `/api/portal/crm/trips/${encodeURIComponent(tripId)}/bookings`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export async function apiAddTripPayment(
  tripId: string,
  payload: {
    trancheLabel: string;
    amountInr: number;
    paymentMode?: "UPI" | "NEFT/IMPS" | "Card" | "Payment Gateway" | "Cash";
    transactionRef?: string;
    notes?: string;
  }
) {
  return authedFetch<{ ok: boolean; payment?: Record<string, unknown>; message?: string }>(
    `/api/portal/crm/trips/${encodeURIComponent(tripId)}/payments`,
    { method: "POST", body: JSON.stringify(payload) }
  );
}

export async function apiVerifyTripPayment(
  tripId: string,
  payload: { paymentId: string; decision: "Verified" | "Rejected" }
) {
  return authedFetch<{ ok: boolean; payment?: Record<string, unknown>; message?: string }>(
    `/api/portal/crm/trips/${encodeURIComponent(tripId)}/payments`,
    { method: "PATCH", body: JSON.stringify(payload) }
  );
}

export async function apiActionTaskInbox(payload: {
  action: "done" | "snooze" | "note" | "approve" | "reject";
  taskId: string;
  tripId?: string | null;
  taskTitle?: string;
  snoozeDays?: number;
  note?: string;
}) {
  return authedFetch<{ ok: boolean; message?: string }>(
    "/api/portal/crm/task-inbox",
    { method: "POST", body: JSON.stringify(payload) }
  );
}

// === Batch 3: Staff Profile & Password Maintenance ===
export interface StaffProfileDetails {
  userId: string;
  email: string;
  fullName: string;
  phoneE164: string;
  role: string;
  professionalTitle: string;
  department: string;
  timezoneWorkingHours: string;
  emergencyStandbyContact: string;
  clientBio: string;
}

export async function apiFetchMyProfile() {
  return authedFetch<{ ok: boolean; profile: StaffProfileDetails }>(
    "/api/portal/profile"
  );
}

export async function apiUpdateMyProfile(payload: {
  email: string;
  userId?: string;
  fullName: string;
  professionalTitle?: string;
  timezoneWorkingHours?: string;
  emergencyStandbyContact?: string;
  clientBio?: string;
}) {
  return authedFetch<{ ok: boolean; message?: string }>(
    "/api/portal/profile",
    { method: "PUT", body: JSON.stringify(payload) }
  );
}

export async function apiChangeMyPassword(payload: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}) {
  return authedFetch<{ ok: boolean; message?: string }>(
    "/api/portal/profile/password",
    { method: "POST", body: JSON.stringify(payload) }
  );
}
