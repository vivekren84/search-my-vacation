import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { usePreventScreenCapture } from "expo-screen-capture";
import { useSmvTheme } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";
import {
  apiFetchAdminDevices,
  apiRevokeAdminDevice,
  type AdminDeviceItem,
} from "@/src/lib/api";

export default function AdminDevicesScreen() {
  usePreventScreenCapture("smv-admin-devices");
  const { colors } = useSmvTheme();
  const { staff } = useAuth();
  const isSuperAdmin = staff?.role === "super_admin";

  const [devices, setDevices] = useState<AdminDeviceItem[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!isSuperAdmin) {
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const res = await apiFetchAdminDevices();
      setDevices(Array.isArray(res.devices) ? res.devices : []);
      setCurrentDeviceId(res.currentDeviceId || null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load devices.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmRevoke = (item: AdminDeviceItem) => {
    Alert.alert(
      "Revoke Session",
      `Force sign-out ${item.staffName} (${item.platform.toUpperCase()})?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Revoke",
          style: "destructive",
          onPress: async () => {
            try {
              await apiRevokeAdminDevice(item.id);
              await load();
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : "Failed to revoke session.");
            }
          },
        },
      ]
    );
  };

  if (!isSuperAdmin) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
        <View style={styles.center}>
          <Text style={{ color: colors.danger, fontWeight: "700" }}>
            Super Admin access required.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Active Staff Devices</Text>
      </View>

      {error && (
        <View style={[styles.errBox, { backgroundColor: colors.dangerBg, borderColor: colors.danger }]}>
          <Text style={{ color: colors.danger, fontSize: 12 }}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accentGold} />
        </View>
      ) : (
        <FlatList
          data={devices}
          keyExtractor={(d) => d.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load();
              }}
              tintColor={colors.accentGold}
            />
          }
          renderItem={({ item }) => {
            const isRevoked = Boolean(item.revoked_at);
            const isSelf = Boolean(currentDeviceId && item.id === currentDeviceId);
            return (
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                    opacity: isRevoked ? 0.65 : 1,
                  },
                ]}
              >
                <View style={styles.topRow}>
                  <Text style={[styles.name, { color: colors.textPrimary }]}>
                    {item.staffName} · {item.platform.toUpperCase()}
                  </Text>
                  {isSelf ? (
                    <Text style={[styles.selfBadge, { color: colors.success }]}>This Device</Text>
                  ) : isRevoked ? (
                    <Text style={{ color: colors.danger, fontSize: 11, fontWeight: "700" }}>
                      {item.revoke_reason || "revoked"}
                    </Text>
                  ) : (
                    <Pressable
                      onPress={() => confirmRevoke(item)}
                      style={[
                        styles.revokeBtn,
                        { backgroundColor: colors.dangerBg, borderColor: colors.danger },
                      ]}
                    >
                      <Text style={{ color: colors.danger, fontSize: 11, fontWeight: "700" }}>
                        Revoke
                      </Text>
                    </Pressable>
                  )}
                </View>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {[item.device_model, item.os_version, item.app_version ? `v${item.app_version}` : null]
                    .filter(Boolean)
                    .join(" · ") || "Standard device"}
                </Text>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  title: { fontSize: 18, fontWeight: "800" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  errBox: { margin: 16, borderWidth: 1, borderRadius: 12, padding: 12 },
  list: { padding: 16, gap: 10 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  name: { fontSize: 14, fontWeight: "700" },
  selfBadge: { fontSize: 11, fontWeight: "800" },
  revokeBtn: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  meta: { fontSize: 12 },
});
