import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim() || undefined;
  const iosUrlScheme = process.env.EXPO_PUBLIC_GOOGLE_IOS_URL_SCHEME?.trim() || undefined;
  const easProjectId = process.env.EAS_PROJECT_ID?.trim() || "33325a94-943e-4456-a3f1-bba4ff4108e7";


  const plugins: ExpoConfig["plugins"] = [
    "expo-router",
    "expo-secure-store",
    "@react-native-vector-icons/ionicons",
    [
      "expo-splash-screen",
      {
        backgroundColor: "#FAF7F1",
        image: "./assets/images/splash-icon.png",
        imageWidth: 160,
        dark: {
          backgroundColor: "#09090B",
          image: "./assets/images/splash-icon.png",
        },
      },
    ],
    [
      "expo-local-authentication",
      {
        faceIDPermission: "Allow SMV Staff to unlock your workspace with biometrics.",
      },
    ],
    [
      "expo-notifications",
      {
        icon: "./assets/images/notification-icon.png",
        color: "#F5951C",
        defaultChannel: "standard_ops_v1",
        enableRemoteNotifications: true,
      },
    ],
  ];

  // Include react-native-nitro-google-signin plugin when Firebase google-services.json or iosUrlScheme is present
  if (googleServicesFile || iosUrlScheme) {
    plugins.push(
      iosUrlScheme
        ? ["react-native-nitro-google-signin", { iosUrlScheme }]
        : "react-native-nitro-google-signin"
    );
  }

  return {
    ...config,
    name: "SMV Staff",
    slug: "smv-staff",
    scheme: "smvstaff",
    owner: "searchmyvacation",
    version: "0.1.0",
    orientation: "portrait",
    userInterfaceStyle: "automatic",
    icon: "./assets/images/icon.png",
    android: {
      package: "com.searchmyvacation.staff",
      adaptiveIcon: {
        foregroundImage: "./assets/images/adaptive-icon.png",
        backgroundColor: "#2A211C",
      },
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    ios: {
      supportsTablet: false,
      bundleIdentifier: "com.searchmyvacation.staff",
    },
    plugins,
    experiments: {
      typedRoutes: true,
    },
    extra: {
      apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? "",
      appEnv: process.env.EXPO_PUBLIC_ENV ?? "development",
      ...(easProjectId ? { eas: { projectId: easProjectId } } : {}),
    },
  };
};
