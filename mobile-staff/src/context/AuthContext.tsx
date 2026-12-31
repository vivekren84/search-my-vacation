import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus, Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as LocalAuthentication from "expo-local-authentication";
import * as ScreenCapture from "expo-screen-capture";
import * as Notifications from "expo-notifications";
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
  apiRefreshSession,
  apiRegisterPushToken,
  apiSendOtp,
  apiVerifyOtp,
  configureApiTokenAdapter,
  SmvApiError,
} from "@/src/lib/api";
import { buildMobileDeviceMetadata } from "@/src/lib/device";
import {
  getExpoPushTokenForDeviceToken,
  maskExpoPushToken,
  registerForExpoPushTokenAsync,
} from "@/src/lib/notifications";

const ACCESS_TOKEN_KEY = "smv_staff_access_token";
const REFRESH_TOKEN_KEY = "smv_staff_refresh_token";
const STAFF_PROFILE_KEY = "smv_staff_profile";
const BIOMETRIC_ENABLED_KEY = "smv_staff_biometric_enabled";
const BIOMETRIC_REFRESH_TOKEN_KEY = "smv_staff_biometric_refresh_token";
const EXPO_PUSH_TOKEN_KEY = "smv_staff_expo_push_token";

export type StaffProfile = NonNullable<StaffAuthSessionResponse["staff"]>;

export interface PushStatusState {
  permission: "unknown" | "granted" | "denied" | "unsupported" | "error";
  maskedToken: string;
  lastError: string | null;
  lastSyncedAt: string | null;
  syncing: boolean;
}

interface AuthContextValue {
  loading: boolean;
  staff: StaffProfile | null;
  biometricLocked: boolean;
  biometricEnabled: boolean;
  biometricAvailable: boolean;
  hasBiometricSignIn: boolean;
  biometricNote: string | null;
  revokedBanner: string | null;
  pushStatus: PushStatusState;
  clearRevokedBanner: () => void;
  unlockWithBiometrics: () => Promise<boolean>;
  toggleBiometrics: (enabled: boolean) => Promise<void>;
  lockApp: () => Promise<void>;
  signInWithBiometrics: () => Promise<StaffAuthSessionResponse | null>;
  refreshPushToken: () => Promise<void>;
  signInWithPassword: (identifier: string, password: string) => Promise<StaffAuthSessionResponse>;
  sendOtp: (identifier: string, channel: "sms" | "email") => Promise<{ destination?: string }>;
  verifyOtp: (identifier: string, code: string) => Promise<StaffAuthSessionResponse>;
  signInWithGoogle: () => Promise<StaffAuthSessionResponse | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const INITIAL_PUSH_STATUS: PushStatusState = {
  permission: "unknown",
  maskedToken: "Not registered",
  lastError: null,
  lastSyncedAt: null,
  syncing: false,
};

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [staff, setStaff] = useState<StaffProfile | null>(null);
  const [biometricEnabled, setBiometricEnabled] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [hasBiometricSignIn, setHasBiometricSignIn] = useState(false);
  const [biometricLocked, setBiometricLocked] = useState(false);
  const [biometricNote, setBiometricNote] = useState<string | null>(null);
  const [revokedBanner, setRevokedBanner] = useState<string | null>(null);
  const [pushStatus, setPushStatus] = useState<PushStatusState>(INITIAL_PUSH_STATUS);

  const googleConfiguredRef = useRef(false);
  const authPromptActiveRef = useRef(false);
  const appStateRef = useRef<AppStateStatus>(
    (AppState.currentState as AppStateStatus) || "active"
  );

  // Prevent screen capture on authenticated staff screens
  useEffect(() => {
    if (staff) {
      ScreenCapture.preventScreenCaptureAsync().catch(() => {});
    } else {
      ScreenCapture.allowScreenCaptureAsync().catch(() => {});
    }
  }, [staff]);

  // Lock workspace on background -> active resume when biometric lock is enabled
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

  const syncBiometricTokenMirror = useCallback(
    async (refreshToken: string | null, enabledOverride?: boolean) => {
      const enabled = enabledOverride ?? biometricEnabled;
      if (!enabled || !refreshToken) {
        await SecureStore.deleteItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY).catch(() => {});
        setHasBiometricSignIn(false);
        return;
      }
      const canBio = SecureStore.canUseBiometricAuthentication();
      if (!canBio) {
        setHasBiometricSignIn(false);
        return;
      }
      try {
        await SecureStore.setItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY, refreshToken, {
          requireAuthentication: true,
          authenticationPrompt: "Enable biometric sign-in for SMV Staff",
        });
        setHasBiometricSignIn(true);
        setBiometricNote(null);
      } catch {
        setHasBiometricSignIn(false);
      }
    },
    [biometricEnabled]
  );

  const refreshPushToken = useCallback(async () => {
    if (Platform.OS !== "android" && Platform.OS !== "ios") {
      setPushStatus({
        permission: "unsupported",
        maskedToken: "Unsupported platform",
        lastError: null,
        lastSyncedAt: null,
        syncing: false,
      });
      return;
    }

    setPushStatus((prev) => ({ ...prev, syncing: true, lastError: null }));
    const reg = await registerForExpoPushTokenAsync();
    if (reg.status !== "granted" || !reg.token) {
      setPushStatus((prev) => ({
        ...prev,
        permission: reg.status,
        lastError: reg.error || "Unable to obtain push token.",
        syncing: false,
      }));
      return;
    }

    try {
      await SecureStore.setItemAsync(EXPO_PUSH_TOKEN_KEY, reg.token);
      await apiRegisterPushToken({
        expoPushToken: reg.token,
        platform: Platform.OS === "ios" ? "ios" : "android",
      });
      setPushStatus({
        permission: "granted",
        maskedToken: maskExpoPushToken(reg.token),
        lastError: null,
        lastSyncedAt: new Date().toISOString(),
        syncing: false,
      });
    } catch (err: unknown) {
      setPushStatus({
        permission: "error",
        maskedToken: maskExpoPushToken(reg.token),
        lastError: err instanceof Error ? err.message : "Failed to sync push token with server.",
        lastSyncedAt: null,
        syncing: false,
      });
    }
  }, []);

  const persistSession = useCallback(
    async (res: StaffAuthSessionResponse, bioOverride?: boolean) => {
      if (res.accessToken) {
        await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, res.accessToken);
      }
      if (res.refreshToken) {
        await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, res.refreshToken);
        await syncBiometricTokenMirror(res.refreshToken, bioOverride);
      }
      if (res.staff) {
        await SecureStore.setItemAsync(STAFF_PROFILE_KEY, JSON.stringify(res.staff));
        setStaff(res.staff);
      }
      setRevokedBanner(null);
      setBiometricLocked(false);
      await refreshPushToken();
    },
    [refreshPushToken, syncBiometricTokenMirror]
  );

  const clearLocalSession = useCallback(
    async (options?: { reason?: string; preserveBiometricSignIn?: boolean }) => {
      const deletions = [
        SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY).catch(() => {}),
        SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY).catch(() => {}),
        SecureStore.deleteItemAsync(STAFF_PROFILE_KEY).catch(() => {}),
      ];
      if (!options?.preserveBiometricSignIn) {
        deletions.push(SecureStore.deleteItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY).catch(() => {}));
        setHasBiometricSignIn(false);
      }
      await Promise.all(deletions);
      setStaff(null);
      setBiometricLocked(false);
      if (options?.reason) {
        const msg =
          options.reason === "SESSION_EXPIRED_DAILY"
            ? "Your 24-hour mobile session expired. Please sign in again."
            : options.reason === "DEVICE_REVOKED"
              ? "This device session was revoked. Please sign in again."
              : "Your session ended. Please sign in again.";
        setRevokedBanner(msg);
      }
    },
    []
  );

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
          await syncBiometricTokenMirror(session.refreshToken);
        }
        if (session.staff) {
          await SecureStore.setItemAsync(STAFF_PROFILE_KEY, JSON.stringify(session.staff));
          setStaff(session.staff);
        }
      },
      onSessionRevoked: (reason) => clearLocalSession({ reason }),
    });
  }, [clearLocalSession, syncBiometricTokenMirror]);

  // Listen for OS push token rotation while authenticated
  useEffect(() => {
    if (!staff || (Platform.OS !== "android" && Platform.OS !== "ios")) return;
    const sub = Notifications.addPushTokenListener(async (devicePushToken) => {
      try {
        const expoToken = await getExpoPushTokenForDeviceToken(devicePushToken);
        if (!expoToken) return;
        await SecureStore.setItemAsync(EXPO_PUSH_TOKEN_KEY, expoToken);
        await apiRegisterPushToken({
          expoPushToken: expoToken,
          platform: Platform.OS === "ios" ? "ios" : "android",
        });
        setPushStatus({
          permission: "granted",
          maskedToken: maskExpoPushToken(expoToken),
          lastError: null,
          lastSyncedAt: new Date().toISOString(),
          syncing: false,
        });
      } catch (err: unknown) {
        setPushStatus((prev) => ({
          ...prev,
          lastError: err instanceof Error ? err.message : "Failed to sync rotated push token.",
        }));
      }
    });
    return () => sub.remove();
  }, [staff]);

  // Startup session restore + biometric readiness check
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const canBio = SecureStore.canUseBiometricAuthentication();
        if (active) setBiometricAvailable(canBio);

        const [accessToken, staffJson, bioPref, cachedPushToken] = await Promise.all([
          SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
          SecureStore.getItemAsync(STAFF_PROFILE_KEY),
          SecureStore.getItemAsync(BIOMETRIC_ENABLED_KEY),
          SecureStore.getItemAsync(EXPO_PUSH_TOKEN_KEY),
        ]);
        if (!active) return;

        const bioOn = bioPref === "true";
        setBiometricEnabled(bioOn);
        setHasBiometricSignIn(bioOn && canBio);
        if (cachedPushToken) {
          setPushStatus((prev) => ({
            ...prev,
            maskedToken: maskExpoPushToken(cachedPushToken),
          }));
        }

        if (accessToken && staffJson) {
          const parsed = JSON.parse(staffJson) as StaffProfile;
          setStaff(parsed);
          if (bioOn) {
            setBiometricLocked(true);
          }
          // Sync push token on startup session restore
          void refreshPushToken();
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
  }, [refreshPushToken]);

  const unlockWithBiometrics = useCallback(async () => {
    authPromptActiveRef.current = true;
    try {
      const hasHardware = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (!hasHardware || !enrolled) {
        setBiometricEnabled(false);
        await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, "false").catch(() => {});
        await SecureStore.deleteItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY).catch(() => {});
        setHasBiometricSignIn(false);
        setBiometricNote("Device biometrics are unavailable or not enrolled. Sign in with credentials.");
        return false;
      }
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: "Unlock SMV Staff",
        cancelLabel: "Cancel",
        fallbackLabel: "Use Device Passcode",
      });
      if (res.success) {
        setBiometricLocked(false);
        setBiometricNote(null);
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
    if (enabled && !SecureStore.canUseBiometricAuthentication()) {
      setBiometricNote("Biometric authentication is not enrolled on this device.");
      return;
    }
    setBiometricEnabled(enabled);
    setBiometricNote(null);
    await SecureStore.setItemAsync(BIOMETRIC_ENABLED_KEY, enabled ? "true" : "false");
    const currentRefresh = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY).catch(() => null);
    if (enabled && currentRefresh) {
      await SecureStore.setItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY, currentRefresh, {
        requireAuthentication: true,
        authenticationPrompt: "Enable biometric sign-in for SMV Staff",
      });
      setHasBiometricSignIn(true);
    } else if (!enabled) {
      await SecureStore.deleteItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY).catch(() => {});
      setHasBiometricSignIn(false);
    }
  }, []);

  const lockApp = useCallback(async () => {
    await clearLocalSession({ preserveBiometricSignIn: true });
  }, [clearLocalSession]);

  const signInWithBiometrics = useCallback(async () => {
    authPromptActiveRef.current = true;
    try {
      // Single OS biometric prompt triggered directly by SecureStore read
      const refreshToken = await SecureStore.getItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY, {
        requireAuthentication: true,
        authenticationPrompt: "Sign in to SMV Staff",
      });
      if (!refreshToken) {
        await SecureStore.deleteItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY).catch(() => {});
        setHasBiometricSignIn(false);
        setBiometricNote("Biometric credential unavailable. Please sign in with your credentials.");
        return null;
      }

      const device = await buildMobileDeviceMetadata();
      const res = await apiRefreshSession(refreshToken, device);
      await persistSession(res, true);
      return res;
    } catch (err: unknown) {
      if (err instanceof SmvApiError && (err.code === "DEVICE_REVOKED" || err.code === "SESSION_EXPIRED_DAILY")) {
        await clearLocalSession({ reason: err.code, preserveBiometricSignIn: false });
        return null;
      }
      await SecureStore.deleteItemAsync(BIOMETRIC_REFRESH_TOKEN_KEY).catch(() => {});
      setHasBiometricSignIn(false);
      setBiometricNote("Biometrics changed or credential expired. Please sign in with credentials.");
      return null;
    } finally {
      authPromptActiveRef.current = false;
    }
  }, [clearLocalSession, persistSession]);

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
      await clearLocalSession({ preserveBiometricSignIn: false });
      setPushStatus(INITIAL_PUSH_STATUS);
    }
  }, [clearLocalSession]);

  return (
    <AuthContext.Provider
      value={{
        loading,
        staff,
        biometricLocked,
        biometricEnabled,
        biometricAvailable,
        hasBiometricSignIn,
        biometricNote,
        revokedBanner,
        pushStatus,
        clearRevokedBanner: () => setRevokedBanner(null),
        unlockWithBiometrics,
        toggleBiometrics,
        lockApp,
        signInWithBiometrics,
        refreshPushToken,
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
