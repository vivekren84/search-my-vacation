import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useSmvTheme } from "@/src/theme/tokens";
import { apiFetchTaskInbox, type TaskInboxItem } from "@/src/lib/api";

export default function TasksScreen() {
  const router = useRouter();
  const { colors } = useSmvTheme();
  const [scope, setScope] = useState<"mine" | "team">("mine");
  const [canViewTeam, setCanViewTeam] = useState(false);
  const [tasks, setTasks] = useState<TaskInboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (targetScope: "mine" | "team") => {
    setError(null);
    try {
      const res = await apiFetchTaskInbox(targetScope);
      setCanViewTeam(Boolean(res.canViewTeam));
      setTasks(Array.isArray(res.tasks) ? res.tasks : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load tasks.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load(scope);
  }, [load, scope]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>My Tasks</Text>
        {canViewTeam && (
          <View style={[styles.seg, { backgroundColor: colors.surfaceElevated, borderColor: colors.border }]}>
            {(["mine", "team"] as const).map((s) => (
              <Pressable
                key={s}
                onPress={() => setScope(s)}
                style={[styles.segBtn, scope === s && { backgroundColor: colors.accentGold }]}
              >
                <Text
                  style={[
                    styles.segTxt,
                    { color: scope === s ? colors.accentText : colors.textMuted },
                  ]}
                >
                  {s === "mine" ? "Mine" : "Team"}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      {error && (
        <View style={[styles.errBox, { backgroundColor: colors.dangerBg, borderColor: colors.danger }]}>
          <Text style={[styles.errText, { color: colors.danger }]}>{error}</Text>
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accentGold} />
        </View>
      ) : (
        <FlatList
          data={tasks}
          keyExtractor={(t) => t.id}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void load(scope);
              }}
              tintColor={colors.accentGold}
            />
          }
          ListEmptyComponent={
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>All caught up.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                if (item.tripId) router.push(`/(tabs)/trips/${item.tripId}`);
              }}
              style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <View style={styles.topRow}>
                <Text style={[styles.cat, { color: colors.accentGold }]}>
                  {item.category.replace("_", " ").toUpperCase()}
                </Text>
                <Text
                  style={[
                    styles.bucket,
                    {
                      color:
                        item.bucket === "overdue"
                          ? colors.danger
                          : item.bucket === "today"
                            ? colors.warning
                            : colors.textMuted,
                    },
                  ]}
                >
                  {item.dueDate}
                </Text>
              </View>
              <Text style={[styles.taskTitle, { color: colors.textPrimary }]}>{item.title}</Text>
              <Text style={[styles.sub, { color: colors.textMuted }]}>{item.subtitle}</Text>
            </Pressable>
          )}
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
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: "800" },
  seg: { flexDirection: "row", borderWidth: 1, borderRadius: 10, padding: 2 },
  segBtn: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8 },
  segTxt: { fontSize: 11, fontWeight: "700" },
  errBox: { margin: 16, borderWidth: 1, borderRadius: 12, padding: 12 },
  errText: { fontSize: 12, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 16, gap: 10 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  topRow: { flexDirection: "row", justifyContent: "space-between" },
  cat: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  bucket: { fontSize: 11, fontWeight: "700" },
  taskTitle: { fontSize: 14, fontWeight: "700" },
  sub: { fontSize: 12 },
});
