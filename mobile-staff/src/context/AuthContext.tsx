import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as LocalAuthentication from "expo-local-authentication";
import * as ScreenCapture from "expo-screen-capture";
import {
  GoogleOneTapSignIn,
  isCancelledResponse,
  isNoSavedCredentialFoundResponse,
  isSuccessResponse,
} from "react-native-nitro-google-signin";
import type { StaffAuthSessionResponse } from "@smv/shared/constants";
import {
  apiDeactivatePushToken,
  apiGoogleMobileSignIn,
  apiLoginWithPassword,
  apiLogout,
  apiRegisterPushToken,
  apiSendOtp,
  apiVerifyOtp,
  configureApiTokenAdapter,
} from "@/src/lib/api";
import { buildMobileDeviceMetadata } from "@/src/lib/device";
import { registerForExpoPushTokenAsync } from "@/src/lib/notifications";

const ACCESS_TOKEN_KEY = "smv_staff_access_token";
const REFRESH_TOKEN_KEY = "smv_staff_refresh_token";
const STAFF_PROFILE_KEY = "smv_staff_profile";
const BIOMETRIC_ENABLED_KEY = "smv_staff_biometric_enabled";
const EXPO_PUSH_TOKEN_KEY = "smv_staff_expo_push_token";

export type StaffProfile = NonNullable<StaffAuthSessionResponse["staff"]>;

interface AuthContextValue {
  loading: boolean;
  staff: StaffProfile | null;
  biometricLocked: boolean;
  biometricEnabled: boolean;
  revokedBanner: string | null;
  clearRevokedBanner: () => void;
  unlockWithBiometrics: () => Promise<boolean>;
  toggleBiometrics: (enabled: boolean) => Promise<void>;
  signInWithPassword: (identifier: string, password: string) => Promise<StaffAuthSessionResponse>;
  sendOtp: (identifier: string, channel: "sms" | "email") => Promise<{ destination?: string }>;
  verifyOtp: (identifier: string, code: string) => Promise<StaffAuthSessionResponse>;
  signInWithGoogle: () => Promise<StaffAuthSessionResponse | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricLocked, setBiometricLocked] = useState(false);
  const [revokedBanner, setRevokedBanner] = useState<string | null>(null);
  const googleConfiguredRef = useRef(false);
  const authPromptActiveRef = useRef(false);

  // Prevent screen capture on authenticated staff screens
  useEffect(() => {
    if (staff) {
      ScreenCapture.preventScreenCaptureAsync().catch(() => {});
    } else {
      ScreenCapture.allowScreenCaptureAsync().catch(() => {});
    }
  }, [staff]);

  // Lock workspace on background -> active resume when biometric lock is enabled
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus) || "active"
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (prev === "background" && nextState === "active" && !authPromptActiveRef.current) {
        if (staff && biometricEnabled) {
          setBiometricLocked(true);
        }
      }
    });
    return () => sub.remove();
  }, [staff, biometricEnabled]);

  const persistSession = useCallback(async (res: StaffAuthSessionResponse) => {
    if (res.accessToken) {
      await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, res.accessToken);
    }
    if (res.refreshToken) {
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, res.refreshToken);
    }
    if (res.staff) {
      await SecureStore.setItemAsync(STAFF_PROFILE_KEY, JSON.stringify(res.staff));
      setStaff(res.staff);
    }
    setRevokedBanner(null);

    // Best-effort push token registration after authenticated mobile session
    if (Platform.OS === "android" || Platform.OS === "ios") {
      try {
        const pushToken = await registerForExpoPushTokenAsync();
        if (pushToken) {
          await SecureStore.setItemAsync(EXPO_PUSH_TOKEN_KEY, pushToken);
          await apiRegisterPushToken({
            expoPushToken: pushToken,
            platform: Platform.OS === "ios" ? "ios" : "android",
          });
        }
      } catch {
        // Non-blocking push registration
      }
    }
  }, []);

  const clearLocalSession = useCallback(async (reason?: string) => {
    await Promise.all([
      SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY).catch(() => {}),
      SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY).catch(() => {}),
      SecureStore.deleteItemAsync(STAFF_PROFILE_KEY).catch(() => {}),
    ]);
    setStaff(null);
    setBiometricLocked(false);
    if (reason) {
      const msg =
        reason === "SESSION_EXPIRED_DAILY"
          ? "Your 24-hour mobile session expired. Please sign in again."
          : reason === "DEVICE_REVOKED"
            ? "This device session was revoked. Please sign in again."
            : "Your session ended. Please sign in again.";
      setRevokedBanner(msg);
    }
  }, []);

  useEffect(() => {
    configureApiTokenAdapter({
      getAccessToken: () => SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      getRefreshToken: () => SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
      onRefreshed: async (session) => {
        if (session.accessToken) {
          await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, session.accessToken);
        }
        if (session.refreshToken) {
          await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, session.refreshToken);
        }
        if (session.staff) {
          await SecureStore.setItemAsync(STAFF_PROFILE_KEY, JSON.stringify(session.staff));
          setStaff(session.staff);
        }
      },
      onSessionRevoked: clearLocalSession,
    });
  }, [clearLocalSession]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [accessToken, staffJson, bioPref] = await Promise.all([
          SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
          SecureStore.getItemAsync(STAFF_PROFILE_KEY),
          SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY),
        ]);
        if (!active) return;
        const bioOn = bioPref === "true";
        setBiometricEnabled(bioOn);
        if (accessToken && staffJson) {
          const parsed = JSON.parse(staffJson) as StaffProfile;
          setStaff(parsed);
          if (bioOn) {
            setBiometricLocked(true);
          }
        }
      } catch {
        // Ignore corrupt store
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const unlockWithBiometrics = useCallback(async () => {
    authPromptActiveRef.current = true;
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        setBiometricLocked(false);
        return true;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: "Unlock SMV Staff",
        cancelLabel: "Cancel",
        fallbackLabel: "Use Device Passcode",
      });
      if (res.success) {
        setBiometricLocked(false);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      authPromptActiveRef.current = false;
    }
  }, []);

  const toggleBiometrics = useCallback(async (enabled: boolean) => {
    setBiometricEnabled(enabled);
    await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, enabled ? "true" : "false");
  }, []);

  const signInWithPassword = useCallback(
    async (identifier: string, password: string) => {
      const device = await buildMobileDeviceMetadata();
      const res = await apiLoginWithPassword({ identifier, password, device });
      await persistSession(res);
      return res;
    },
    [persistSession]
  );

  const sendOtp = useCallback(async (identifier: string, channel: "sms" | "email") => {
    const res = await apiSendOtp({ identifier, channel });
    return { destination: res.destination };
  }, []);

  const verifyOtp = useCallback(
    async (identifier: string, code: string) => {
      const device = await buildMobileDeviceMetadata();
      const res = await apiVerifyOtp({ identifier, code, device });
      await persistSession(res);
      return res;
    },
    [persistSession]
  );

  const signInWithGoogle = useCallback(async () => {
    const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
    if (!webClientId) {
      throw new Error("EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID is not configured.");
    }
    if (!googleConfiguredRef.current) {
      GoogleOneTapSignIn.configure({
        webClientId,
        scopes: ["email", "profile"],
      });
      googleConfiguredRef.current = true;
    }
    authPromptActiveRef.current = true;
    try {
      await GoogleOneTapSignIn.checkPlayServices();
      let result = await GoogleOneTapSignIn.signIn();
      if (isNoSavedCredentialFoundResponse(result)) {
        result = await GoogleOneTapSignIn.presentExplicitSignIn();
      }
      if (isCancelledResponse(result)) {
        return null;
      }
      if (!isSuccessResponse(result) || !result.data.idToken) {
        throw new Error("Google Sign-In did not return an ID token.");
      }
      const device = await buildMobileDeviceMetadata();
      const res = await apiGoogleMobileSignIn({
        idToken: result.data.idToken,
        device,
      });
      await persistSession(res);
      return res;
    } finally {
      authPromptActiveRef.current = false;
    }
  }, [persistSession]);

  const signOut = useCallback(async () => {
    try {
      const pushToken = await SecureStore.getItemAsync(EXPO_PUSH_TOKEN_KEY).catch(() => null);
      await apiDeactivatePushToken(pushToken || undefined).catch(() => {});
      await apiLogout().catch(() => {});
      await GoogleOneTapSignIn.signOut().catch(() => {});
    } finally {
      await SecureStore.deleteItemAsync(EXPO_PUSH_TOKEN_KEY).catch(() => {});
      await clearLocalSession();
    }
  }, [clearLocalSession]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        staff,
        biometricLocked,
        biometricEnabled,
        revokedBanner,
        clearRevokedBanner: () => setRevokedBanner(null),
        unlockWithBiometrics,
        toggleBiometrics,
        signInWithPassword,
        sendOtp,
        verifyOtp,
        signInWithGoogle,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
