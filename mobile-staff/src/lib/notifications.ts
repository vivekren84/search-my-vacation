import { Platform } from "react-native";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import Constants from "expo-constants";
import { ANDROID_PUSH_CHANNELS } from "@smv/shared/constants";

// SDK 58 handler shape (shouldShowAlert is deprecated)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export interface PushRegistrationResult {
  status: "granted" | "denied" | "unsupported" | "error";
  token: string | null;
  error?: string;
}

export function maskExpoPushToken(token: string | null | undefined): string {
  if (!token) return "Not registered";
  const match = token.match(/^ExponentPushToken\[(.+)\]$/);
  if (match && match[1]) {
    const inner = match[1];
    if (inner.length <= 10) return `ExponentPushToken[${inner}]`;
    return `ExponentPushToken[${inner.slice(0, 4)}…${inner.slice(-4)}]`;
  }
  if (token.length <= 10) return token;
  return `${token.slice(0, 4)}…${token.slice(-4)}`;
}

export async function configureAndroidNotificationChannels(): Promise<void> {
  if (Platform.OS !== "android") return;

  await Notifications.setNotificationChannelAsync(ANDROID_PUSH_CHANNELS.URGENT_TRAVEL, {
    name: "Urgent Travel Alerts",
    description: "T-2 placards and active trip departure checks (bypasses quiet hours).",
    importance: Notifications.AndroidImportance.MAX,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: "#F5951C",
    bypassDnd: true,
  });

  await Notifications.setNotificationChannelAsync(ANDROID_PUSH_CHANNELS.STANDARD_OPS, {
    name: "Standard Operations",
    description: "48h quote expiry, vendor payouts, and morning digest alerts.",
    importance: Notifications.AndroidImportance.HIGH,
    lightColor: "#F5951C",
  });
}

export async function getExpoPushTokenForDeviceToken(
  devicePushToken?: Notifications.DevicePushToken
): Promise<string | null> {
  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;

  const options: Notifications.ExpoPushTokenOptions = {};
  if (projectId) options.projectId = projectId;
  if (devicePushToken) options.devicePushToken = devicePushToken;

  const tokenResult = await Notifications.getExpoPushTokenAsync(
    Object.keys(options).length > 0 ? options : undefined
  );
  return tokenResult.data || null;
}

export async function registerForExpoPushTokenAsync(): Promise<PushRegistrationResult> {
  if (!Device.isDevice) {
    return {
      status: "unsupported",
      token: null,
      error: "Push notifications require a physical device.",
    };
  }

  try {
    // Configure Android channels BEFORE checking/requesting permissions
    await configureAndroidNotificationChannels();

    const { status: existingStatus } = await Notifications.getPermissionsAsync();
    let finalStatus = existingStatus;
    if (existingStatus !== "granted") {
      const { status } = await Notifications.requestPermissionsAsync();
      finalStatus = status;
    }

    if (finalStatus !== "granted") {
      return {
        status: "denied",
        token: null,
        error: "Notification permission denied in OS settings.",
      };
    }

    const token = await getExpoPushTokenForDeviceToken();
    if (!token) {
      return {
        status: "error",
        token: null,
        error: "Expo push token was empty.",
      };
    }

    return { status: "granted", token };
  } catch (err: unknown) {
    return {
      status: "error",
      token: null,
      error: err instanceof Error ? err.message : "Failed to register push token.",
    };
  }
}
