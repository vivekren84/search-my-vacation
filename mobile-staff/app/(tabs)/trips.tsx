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
import { useAuth } from "@/src/context/AuthContext";
import { apiFetchTrips, type TripListItem } from "@/src/lib/api";

function fmtInr(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `₹${Number(n).toLocaleString("en-IN")}`;
}

export default function TripsScreen() {
  const router = useRouter();
  const { colors } = useSmvTheme();
  const { staff } = useAuth();
  const [trips, setTrips] = useState<TripListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await apiFetchTrips();
      setTrips(Array.isArray(res.trips) ? res.trips : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load journeys.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Operations &amp; Trips</Text>
          <Text style={[styles.sub, { color: colors.textMuted }]}>
            {staff?.fullName || "Advisor"} · {staff?.role?.replace("_", " ")}
          </Text>
        </View>
        <View style={[styles.countPill, { backgroundColor: colors.warningBg, borderColor: colors.accentGold }]}>
          <Text style={[styles.countText, { color: colors.accentGold }]}>{trips.length} Active</Text>
        </View>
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
          data={trips}
          keyExtractor={(item) => item.id}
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
          ListEmptyComponent={
            <View style={[styles.emptyCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                No active journeys found.
              </Text>
            </View>
          }
          renderItem={({ item }) => {
            const isMine = Boolean(staff?.userId && item.leadOwnerId === staff.userId);
            const isUnassigned = !item.leadOwnerId;
            return (
              <Pressable
                onPress={() => router.push(`/(tabs)/trips/${item.id}`)}
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: isMine ? colors.success : colors.border,
                  },
                ]}
              >
                <View style={styles.cardTop}>
                  <Text style={[styles.dealRef, { color: colors.accentGold }]}>
                    {item.dealReferenceId} · {item.destination}
                  </Text>
                  <View
                    style={[
                      styles.ownerBadge,
                      {
                        backgroundColor: isMine
                          ? colors.successBg
                          : isUnassigned
                            ? colors.warningBg
                            : colors.surfaceElevated,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.ownerText,
                        {
                          color: isMine
                            ? colors.success
                            : isUnassigned
                              ? colors.accentGold
                              : colors.textMuted,
                        },
                      ]}
                    >
                      {isMine ? "Assigned to You" : isUnassigned ? "Unassigned" : item.leadOwnerName}
                    </Text>
                  </View>
                </View>

                <Text style={[styles.clientName, { color: colors.textPrimary }]}>
                  {item.customerName}
                </Text>
                <Text style={[styles.meta, { color: colors.textMuted }]}>
                  {item.dealStage} · {item.durationLabel} · Prob {item.bookingProbability}%
                </Text>

                <View style={[styles.finRow, { borderTopColor: colors.border }]}>
                  <View style={styles.finCell}>
                    <Text style={[styles.finLbl, { color: colors.textMuted }]}>Sell</Text>
                    <Text style={[styles.finVal, { color: colors.textPrimary }]}>
                      {fmtInr(item.quotePrice)}
                    </Text>
                  </View>
                  <View style={styles.finCell}>
                    <Text style={[styles.finLbl, { color: colors.textMuted }]}>Cost</Text>
                    <Text style={[styles.finVal, { color: colors.textPrimary }]}>
                      {fmtInr(item.actualCost)}
                    </Text>
                  </View>
                  <View style={styles.finCell}>
                    <Text style={[styles.finLbl, { color: colors.textMuted }]}>Margin</Text>
                    <Text style={[styles.finVal, { color: colors.success }]}>
                      {fmtInr(item.profit)}
                    </Text>
                  </View>
                  <View style={styles.finCell}>
                    <Text style={[styles.finLbl, { color: colors.textMuted }]}>Due</Text>
                    <Text style={[styles.finVal, { color: colors.accentGold }]}>
                      {fmtInr(item.balanceDue)}
                    </Text>
                  </View>
                </View>
              </Pressable>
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
  sub: { fontSize: 12, marginTop: 2 },
  countPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  countText: { fontSize: 11, fontWeight: "700" },
  errBox: { margin: 16, borderWidth: 1, borderRadius: 12, padding: 12 },
  errText: { fontSize: 12, fontWeight: "600" },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  list: { padding: 16, gap: 12 },
  emptyCard: { borderWidth: 1, borderRadius: 16, padding: 24, alignItems: "center" },
  emptyText: { fontSize: 13 },
  card: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 6 },
  cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  dealRef: { fontSize: 12, fontWeight: "800", flex: 1 },
  ownerBadge: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  ownerText: { fontSize: 10, fontWeight: "700" },
  clientName: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 12 },
  finRow: { flexDirection: "row", borderTopWidth: 1, paddingTop: 8, marginTop: 4 },
  finCell: { flex: 1 },
  finLbl: { fontSize: 10 },
  finVal: { fontSize: 12, fontWeight: "700", marginTop: 2 },
});
