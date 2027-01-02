import React, { useCallback, useEffect, useMemo, useState } from "react";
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
  apiClearRevokedDevices,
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
  const [viewFilter, setViewFilter] = useState<"active" | "revoked">("active");
  const [clearing, setClearing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { activeCount, revokedCount, visibleDevices } = useMemo(() => {
    const active: AdminDeviceItem[] = [];
    const revoked: AdminDeviceItem[] = [];
    for (const d of devices) {
      if (d.revoked_at) revoked.push(d);
      else active.push(d);
    }
    return {
      activeCount: active.length,
      revokedCount: revoked.length,
      visibleDevices: viewFilter === "active" ? active : revoked,
    };
  }, [devices, viewFilter]);

  const confirmClearRevoked = () => {
    if (clearing || revokedCount === 0) return;
    Alert.alert(
      "Clear Revoked History",
      `Remove all ${revokedCount} revoked session records? Active sessions are untouched.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            setClearing(true);
            try {
              await apiClearRevokedDevices();
              await load();
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : "Failed to clear revoked history.");
            } finally {
              setClearing(false);
            }
          },
        },
      ]
    );
  };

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

  const { activeCount, revokedCount, visibleDevices } = useMemo(() => {
    const active: AdminDeviceItem[] = [];
    const revoked: AdminDeviceItem[] = [];
    for (const d of devices) {
      if (d.revoked_at) revoked.push(d);
      else active.push(d);
    }
    return {
      activeCount: active.length,
      revokedCount: revoked.length,
      visibleDevices: viewFilter === "active" ? active : revoked,
    };
  }, [devices, viewFilter]);

  const confirmClearRevoked = () => {
    if (clearing || revokedCount === 0) return;
    Alert.alert(
      "Clear Revoked History",
      `Remove all ${revokedCount} revoked session records? Active sessions are untouched.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Clear All",
          style: "destructive",
          onPress: async () => {
            setClearing(true);
            try {
              await apiClearRevokedDevices();
              await load();
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : "Failed to clear revoked history.");
            } finally {
              setClearing(false);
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
        {revokedCount > 0 && (
          <Pressable
            onPress={confirmClearRevoked}
            disabled={clearing}
            style={[styles.clearBtn, { borderColor: colors.danger, backgroundColor: colors.dangerBg }]}
          >
            <Text style={[styles.clearBtnTxt, { color: colors.danger }]}>
              {clearing ? "Clearing..." : "Clear Revoked"}
            </Text>
          </Pressable>
        )}
      </View>

      <View style={[styles.filterRow, { borderBottomColor: colors.border }]}>
        {(
          [
            { id: "active", label: `Active (${activeCount})` },
            { id: "revoked", label: `Revoked (${revokedCount})` },
          ] as const
        ).map((chip) => {
          const active = viewFilter === chip.id;
          return (
            <Pressable
              key={chip.id}
              onPress={() => setViewFilter(chip.id)}
              style={[
                styles.filterChip,
                {
                  borderColor: active ? colors.accentGold : colors.border,
                  backgroundColor: active ? colors.accentGold : colors.surface,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterChipTxt,
                  { color: active ? colors.accentText : colors.textSecondary },
                ]}
              >
                {chip.label}
              </Text>
            </Pressable>
          );
        })}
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
          data={visibleDevices}
          keyExtractor={(d) => d.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                {viewFilter === "active"
                  ? "No active staff device sessions."
                  : "No revoked device history."}
              </Text>
            </View>
          }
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
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: "800" },
  clearBtn: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  clearBtnTxt: { fontSize: 11, fontWeight: "700" },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  filterChipTxt: { fontSize: 12, fontWeight: "700" },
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
