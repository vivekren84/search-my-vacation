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

export async function registerForExpoPushTokenAsync(): Promise<string | null> {
  if (!Device.isDevice) {
    return null;
  }

  await configureAndroidNotificationChannels();

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;
  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== "granted") {
    return null;
  }

  const projectId =
    Constants.expoConfig?.extra?.eas?.projectId ??
    Constants.easConfig?.projectId;

  const tokenResult = projectId
    ? await Notifications.getExpoPushTokenAsync({ projectId })
    : await Notifications.getExpoPushTokenAsync();

  return tokenResult.data || null;
}
