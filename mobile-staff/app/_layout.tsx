import React, { useEffect } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import * as SplashScreen from "expo-splash-screen";
import * as Notifications from "expo-notifications";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SmvThemeProvider, useSmvTheme } from "@/src/theme/tokens";
import { AuthProvider, useAuth } from "@/src/context/AuthContext";

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const router = useRouter();
  const segments = useSegments();
  const { colors } = useSmvTheme();
  const { loading, staff, biometricLocked, unlockWithBiometrics, signOut } = useAuth();

  useEffect(() => {
    if (!loading) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [loading]);

  // Auth route guard
  useEffect(() => {
    if (loading) return;
    const inLogin = segments[0] === "login";
    if (!staff && !inLogin) {
      router.replace("/login");
    } else if (staff && inLogin) {
      router.replace("/(tabs)/trips");
    }
  }, [loading, staff, segments, router]);

  // Notification tap deep-link routing (/(tabs)/trips/[id] or /(tabs)/tasks)
  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as
        | { route?: string; dealId?: string }
        | undefined;
      if (!staff) return;
      if (data?.route && typeof data.route === "string") {
        router.push(data.route as never);
      } else if (data?.dealId) {
        router.push(`/(tabs)/trips/${data.dealId}` as never);
      }
    });
    return () => sub.remove();
  }, [staff, router]);

  if (loading) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.accentGold} />
      </View>
    );
  }

  if (staff && biometricLocked) {
    return (
      <View style={[styles.lockWrap, { backgroundColor: colors.background }]}>
        <StatusBar style={colors.isDark ? "light" : "dark"} />
        <View
          style={[
            styles.lockCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.brand, { color: colors.accentGold }]}>SEARCH MY VACATION</Text>
          <Text style={[styles.lockTitle, { color: colors.textPrimary }]}>Workspace Locked</Text>
          <Text style={[styles.lockSub, { color: colors.textMuted }]}>
            Verify with biometrics to resume your Advisory Workspace session.
          </Text>
          <Pressable
            onPress={() => void unlockWithBiometrics()}
            style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.accentText }]}>
              Unlock with Biometrics
            </Text>
          </Pressable>
          <Pressable onPress={() => void signOut()} style={styles.secondaryLink}>
            <Text style={[styles.secondaryLinkText, { color: colors.textSecondary }]}>
              Sign out &amp; use credentials
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <>
      <StatusBar style={colors.isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="login" />
        <Stack.Screen name="(tabs)" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SmvThemeProvider>
        <AuthProvider>
          <RootNavigator />
        </AuthProvider>
      </SmvThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  lockWrap: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  lockCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    gap: 12,
  },
  brand: { fontSize: 12, fontWeight: "800", letterSpacing: 1.5 },
  lockTitle: { fontSize: 20, fontWeight: "700" },
  lockSub: { fontSize: 13, lineHeight: 19 },
  primaryBtn: {
    marginTop: 8,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
  },
  primaryBtnText: { fontSize: 14, fontWeight: "700" },
  secondaryLink: { paddingVertical: 10, alignItems: "center" },
  secondaryLinkText: { fontSize: 13, fontWeight: "600" },
});
