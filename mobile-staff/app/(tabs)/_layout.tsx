import React from "react";
import { Text } from "react-native";
import { Tabs } from "expo-router";
import { useSmvTheme } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";

export default function TabsLayout() {
  const { colors } = useSmvTheme();
  const { staff } = useAuth();
  const isSuperAdmin = staff?.role === "super_admin";

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accentGold,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "700" },
      }}
    >
      <Tabs.Screen
        name="trips"
        options={{
          title: "Trips",
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 16 }}>🧭</Text>,
        }}
      />
      <Tabs.Screen
        name="tasks"
        options={{
          title: "Tasks",
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 16 }}>✓</Text>,
        }}
      />
      <Tabs.Screen
        name="devices"
        options={{
          title: "Devices",
          href: isSuperAdmin ? undefined : null,
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 16 }}>📱</Text>,
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: "Profile",
          tabBarIcon: ({ color }) => <Text style={{ color, fontSize: 16 }}>👤</Text>,
        }}
      />
      <Tabs.Screen name="trips/[id]" options={{ href: null }} />
    </Tabs>
  );
}
