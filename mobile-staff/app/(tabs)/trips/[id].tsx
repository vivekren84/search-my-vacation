import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSmvTheme } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";
import { apiFetchTripDetail } from "@/src/lib/api";

function fmtInr(v: unknown): string {
  const num = Number(v ?? 0);
  return `₹${Number.isFinite(num) ? num.toLocaleString("en-IN") : "0"}`;
}

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useSmvTheme();
  const { staff } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof apiFetchTripDetail>> | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    apiFetchTripDetail(id)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load journey.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const trip = detail?.trip;
  const customer = detail?.customer;
  const isDeskReadOnly =
    staff?.role === "desk_user" &&
    Boolean(trip?.lead_owner_id) &&
    trip?.lead_owner_id !== staff?.userId;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={[styles.backText, { color: colors.accentGold }]}>← Trips</Text>
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
          {String(trip?.deal_reference_id || "Journey Detail")}
        </Text>
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accentGold} />
        </View>
      ) : error || !trip ? (
        <View style={styles.center}>
          <Text style={[styles.errText, { color: colors.danger }]}>
            {error || "Journey not found."}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll}>
          {isDeskReadOnly && (
            <View style={[styles.banner, { backgroundColor: colors.warningBg, borderColor: colors.accentGold }]}>
              <Text style={[styles.bannerText, { color: colors.warning }]}>
                View-Only Mode: Assigned to another advisor (Rule A.3).
              </Text>
            </View>
          )}

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.dest, { color: colors.accentGold }]}>
              {String(trip.destination || "Destination")} · {String(trip.deal_stage || "")}
            </Text>
            <Text style={[styles.client, { color: colors.textPrimary }]}>
              {String(customer?.primary_name || "Traveller")}
            </Text>
            <Text style={[styles.sub, { color: colors.textMuted }]}>
              {String(trip.start_date || "Dates flexible")} → {String(trip.end_date || "TBD")}
            </Text>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.secTitle, { color: colors.textSecondary }]}>Commercial Summary</Text>
            <View style={styles.row}>
              <Text style={[styles.lbl, { color: colors.textMuted }]}>Quote Price</Text>
              <Text style={[styles.val, { color: colors.textPrimary }]}>{fmtInr(trip.quote_price)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={[styles.lbl, { color: colors.textMuted }]}>Vendor Cost</Text>
              <Text style={[styles.val, { color: colors.textPrimary }]}>{fmtInr(trip.actual_cost)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={[styles.lbl, { color: colors.textMuted }]}>5% Margin GST</Text>
              <Text style={[styles.val, { color: colors.textPrimary }]}>{fmtInr(trip.gst_amount)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={[styles.lbl, { color: colors.textMuted }]}>Net Profit</Text>
              <Text style={[styles.val, { color: colors.success }]}>{fmtInr(trip.profit)}</Text>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.secTitle, { color: colors.textSecondary }]}>
              Allocations &amp; Activity
            </Text>
            <Text style={[styles.sub, { color: colors.textMuted }]}>
              {detail?.bookings?.length || 0} bookings · {detail?.payments?.length || 0} payment tranches ·{" "}
              {detail?.events?.length || 0} timeline events
            </Text>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  backBtn: { paddingVertical: 4, paddingRight: 8 },
  backText: { fontSize: 14, fontWeight: "700" },
  headerTitle: { fontSize: 16, fontWeight: "800", flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  errText: { fontSize: 13, fontWeight: "600", textAlign: "center" },
  scroll: { padding: 16, gap: 12 },
  banner: { borderWidth: 1, borderRadius: 12, padding: 10 },
  bannerText: { fontSize: 12, fontWeight: "700" },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  dest: { fontSize: 12, fontWeight: "800" },
  client: { fontSize: 18, fontWeight: "700" },
  sub: { fontSize: 12 },
  secTitle: { fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.8 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  lbl: { fontSize: 13 },
  val: { fontSize: 13, fontWeight: "700" },
});
