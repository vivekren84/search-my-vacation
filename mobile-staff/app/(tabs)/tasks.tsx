import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useSmvTheme } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";
import {
  apiActionTaskInbox,
  apiFetchTaskInbox,
  type TaskInboxItem,
} from "@/src/lib/api";

type BucketFilter = "all" | "overdue" | "today" | "next_7_days" | "upcoming";

export default function TasksScreen() {
  const router = useRouter();
  const { colors } = useSmvTheme();
  const { staff } = useAuth();
  const [scope, setScope] = useState<"mine" | "team">("mine");
  const [bucketFilter, setBucketFilter] = useState<BucketFilter>("all");
  const [canViewTeam, setCanViewTeam] = useState(false);
  const [tasks, setTasks] = useState<TaskInboxItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isPrivilegedOrAbove =
    staff?.role === "privilege_user" ||
    staff?.role === "administrator" ||
    staff?.role === "super_admin";
  const isSuperAdmin = staff?.role === "super_admin";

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

  const counts = useMemo(() => {
    const c = { all: tasks.length, overdue: 0, today: 0, next_7_days: 0, upcoming: 0 };
    for (const t of tasks) {
      c[t.bucket] += 1;
    }
    return c;
  }, [tasks]);

  const filteredTasks = useMemo(() => {
    if (bucketFilter === "all") return tasks;
    return tasks.filter((t) => t.bucket === bucketFilter);
  }, [tasks, bucketFilter]);

  const handleAction = async (
    item: TaskInboxItem,
    action: "done" | "snooze" | "approve" | "reject"
  ) => {
    if (busyTaskId) return;
    setBusyTaskId(item.id);
    setError(null);
    try {
      await apiActionTaskInbox({
        action,
        taskId: item.id,
        tripId: item.tripId,
        taskTitle: item.title,
        snoozeDays: action === "snooze" ? 3 : undefined,
      });
      await load(scope);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update task.");
    } finally {
      setBusyTaskId(null);
    }
  };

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

      <View style={[styles.filterBarWrap, { borderBottomColor: colors.border }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filterBar}
          contentContainerStyle={styles.filterBarContent}
        >
          {(
            [
              { id: "all", label: `All (${counts.all})` },
              { id: "overdue", label: `Overdue (${counts.overdue})` },
              { id: "today", label: `Today (${counts.today})` },
              { id: "next_7_days", label: `Next 7d (${counts.next_7_days})` },
              { id: "upcoming", label: `Upcoming (${counts.upcoming})` },
            ] as Array<{ id: BucketFilter; label: string }>
          ).map((chip) => {
            const active = bucketFilter === chip.id;
            return (
              <Pressable
                key={chip.id}
                onPress={() => setBucketFilter(chip.id)}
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
        </ScrollView>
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
          data={filteredTasks}
          keyExtractor={(t) => t.id}
          style={styles.listFlex}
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
          renderItem={({ item }) => {
            const isDel = item.id.startsWith("del-");
            const isIdChg = item.id.startsWith("idchg-");
            const isVendorPayout = item.category === "vendor_payout";
            const isBusy = busyTaskId === item.id;

            const canApproveDel = isDel && isSuperAdmin;
            const canApproveIdChg = isIdChg && isPrivilegedOrAbove;
            const canStandardAction =
              !isDel && !isIdChg && (!isVendorPayout || isPrivilegedOrAbove);

            return (
              <View
                style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
              >
                <Pressable
                  onPress={() => {
                    if (item.tripId) router.push(`/(tabs)/trips/${item.tripId}`);
                  }}
                  style={styles.cardBody}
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

                <View style={styles.actionRow}>
                  {item.tripId && (
                    <Pressable
                      onPress={() => router.push(`/(tabs)/trips/${item.tripId}`)}
                      style={[styles.actionBtn, { borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
                    >
                      <Text style={[styles.actionTxt, { color: colors.textSecondary }]}>Open Trip</Text>
                    </Pressable>
                  )}

                  {(canApproveDel || canApproveIdChg) && (
                    <>
                      <Pressable
                        disabled={isBusy}
                        onPress={() => void handleAction(item, "approve")}
                        style={[styles.actionBtn, { borderColor: colors.success, backgroundColor: colors.successBg }]}
                      >
                        <Text style={[styles.actionTxt, { color: colors.success }]}>
                          {isBusy ? "..." : "Approve"}
                        </Text>
                      </Pressable>
                      <Pressable
                        disabled={isBusy}
                        onPress={() => void handleAction(item, "reject")}
                        style={[styles.actionBtn, { borderColor: colors.danger, backgroundColor: colors.dangerBg }]}
                      >
                        <Text style={[styles.actionTxt, { color: colors.danger }]}>Reject</Text>
                      </Pressable>
                    </>
                  )}

                  {canStandardAction && (
                    <>
                      <Pressable
                        disabled={isBusy}
                        onPress={() => void handleAction(item, "done")}
                        style={[styles.actionBtn, { borderColor: colors.accentGold, backgroundColor: colors.warningBg }]}
                      >
                        <Text style={[styles.actionTxt, { color: colors.accentGold }]}>
                          {isBusy ? "..." : "Done"}
                        </Text>
                      </Pressable>
                      {item.tripId && (
                        <Pressable
                          disabled={isBusy}
                          onPress={() => void handleAction(item, "snooze")}
                          style={[styles.actionBtn, { borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
                        >
                          <Text style={[styles.actionTxt, { color: colors.textMuted }]}>Snooze 3d</Text>
                        </Pressable>
                      )}
                    </>
                  )}

                  {((isDel && !isSuperAdmin) || (isIdChg && !isPrivilegedOrAbove) || (isVendorPayout && !isPrivilegedOrAbove)) && (
                    <Text style={[styles.readOnlyTag, { color: colors.textMuted }]}>
                      View only
                    </Text>
                  )}
                </View>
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
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  title: { fontSize: 18, fontWeight: "800" },
  seg: { flexDirection: "row", borderWidth: 1, borderRadius: 10, padding: 2 },
  segBtn: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8 },
  segTxt: { fontSize: 11, fontWeight: "700" },
  filterBarWrap: { flexShrink: 0, borderBottomWidth: 1 },
  filterBar: { flexGrow: 0, flexShrink: 0 },
  filterBarContent: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  filterChip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    minHeight: 32,
    justifyContent: "center",
    alignItems: "center",
  },
  filterChipTxt: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    includeFontPadding: false,
  },
  listFlex: { flex: 1 },
  errBox: { margin: 16, borderWidth: 1, borderRadius: 12, padding: 12 },
  errText: { fontSize: 12, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 16, gap: 10 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  cardBody: { gap: 4 },
  topRow: { flexDirection: "row", justifyContent: "space-between" },
  cat: { fontSize: 10, fontWeight: "800", letterSpacing: 0.8 },
  bucket: { fontSize: 11, fontWeight: "700" },
  taskTitle: { fontSize: 14, fontWeight: "700" },
  sub: { fontSize: 12 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 2 },
  actionBtn: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  actionTxt: { fontSize: 11, fontWeight: "700" },
  readOnlyTag: { fontSize: 11, fontStyle: "italic" },
});
