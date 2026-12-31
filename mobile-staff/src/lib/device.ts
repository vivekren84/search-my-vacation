import { Platform } from "react-native";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import type { MobileDeviceMetadata } from "@smv/shared/constants";

const DEVICE_INSTALL_ID_KEY = "smv_staff_device_install_id";

export async function getOrCreateDeviceInstallId(): Promise<string> {
  try {
    const existing = await SecureStore.getItemAsync(DEVICE_INSTALL_ID_KEY);
    if (existing && existing.trim()) {
      return existing.trim();
    }
    const generated = Crypto.randomUUID();
    await SecureStore.setItemAsync(DEVICE_INSTALL_ID_KEY, generated);
    return generated;
  } catch {
    return Crypto.randomUUID();
  }
}

export async function buildMobileDeviceMetadata(): Promise<MobileDeviceMetadata> {
  const deviceInstallId = await getOrCreateDeviceInstallId();
  const platform: MobileDeviceMetadata["platform"] =
    Platform.OS === "ios" ? "ios" : Platform.OS === "android" ? "android" : "web";

  return {
    deviceInstallId,
    platform,
    deviceModel: Device.modelName || Device.deviceName || undefined,
    osVersion: Device.osVersion || undefined,
    appVersion: Constants.expoConfig?.version || "0.1.0",
  };
}
