import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useSmvTheme } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";
import {
  apiCreateTrip,
  apiFetchDepartureReminders,
  apiFetchPendingTestimonials,
  apiFetchPlacardReminders,
  apiFetchQuoteAlerts,
  apiFetchTrips,
  type TripListItem,
} from "@/src/lib/api";
import {
  ActionRemindersModal,
  type ActionRemindersData,
} from "@/src/components/ActionRemindersModal";

type TripBucketFilter =
  | "enquiries"
  | "planning"
  | "confirmed"
  | "travel"
  | "on_hold"
  | "complete"
  | "lost_cancelled";

function classifyTripBucket(
  trip: TripListItem,
  todayIso: string
): TripBucketFilter | "archived" {
  const ds = (trip.dealStage || "").trim().toLowerCase();
  const ts = (trip.tripStatus || "").trim().toLowerCase();
  const ps = (trip.paymentStatus || "").trim().toLowerCase();

  if (trip.isArchived === true || ds === "archived") return "archived";
  if (["lost", "cancelled"].includes(ds) || ["lost", "cancelled"].includes(ts)) {
    return "lost_cancelled";
  }
  if (ds === "on hold" || ts === "on hold") return "on_hold";
  if (
    ts.includes("complete") ||
    ts.includes("returned") ||
    ds === "completed" ||
    ds === "complete" ||
    ds === "closed won"
  ) {
    return "complete";
  }

  const isDateInFlight =
    ds.includes("book") &&
    Boolean(trip.startDate) &&
    Boolean(trip.endDate) &&
    todayIso >= (trip.startDate || "") &&
    todayIso <= (trip.endDate || "");

  if (
    isDateInFlight ||
    ts === "in progress" ||
    ts.includes("in travel") ||
    ts.includes("travel") ||
    ts.includes("active") ||
    ts.includes("on tour") ||
    ds.includes("in travel")
  ) {
    return "travel";
  }

  if (
    ds.includes("book") ||
    ds.includes("won") ||
    ds.includes("deposit") ||
    ps.includes("advance") ||
    ps.includes("paid") ||
    ps.includes("won") ||
    ts.includes("confirmed") ||
    ts.includes("booked")
  ) {
    return "confirmed";
  }

  if (
    ds === "in progress" ||
    ds.includes("progress") ||
    ds.includes("proposal") ||
    ds.includes("quote") ||
    ds.includes("plan") ||
    ds.includes("discussion") ||
    ts.includes("quote")
  ) {
    return "planning";
  }

  return "enquiries";
}

const EMPTY_BUCKET_COPY: Record<TripBucketFilter, string> = {
  enquiries: "No new enquiries found.",
  planning: "No journeys in planning.",
  confirmed: "No confirmed journeys found.",
  travel: "No journeys currently in travel.",
  on_hold: "No journeys on hold.",
  complete: "No completed journeys found.",
  lost_cancelled: "No lost or cancelled journeys found.",
};

function fmtInr(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `₹${Math.round(Number(n)).toLocaleString("en-IN")}`;
}

export default function TripsScreen() {
  const router = useRouter();
  const { colors } = useSmvTheme();
  const { staff, biometricLocked } = useAuth();
  const [trips, setTrips] = useState<TripListItem[]>([]);
  const [bucketFilter, setBucketFilter] = useState<TripBucketFilter>("enquiries");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reminders, setReminders] = useState<ActionRemindersData>({
    placards: [],
    departures: [],
    quotes: [],
    reviews: [],
  });
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const autoOpenedOnceRef = useRef(false);

  // New Journey modal state
  const [newOpen, setNewOpen] = useState(false);
  const [newDest, setNewDest] = useState("");
  const [newName, setNewName] = useState("");
  const [newMobile, setNewMobile] = useState("");
  const [newScope, setNewScope] = useState<"Domestic" | "International">("Domestic");
  const [newNotes, setNewNotes] = useState("");
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState<string | null>(null);

  const loadReminders = useCallback(async () => {
    if (!staff || biometricLocked) return;
    const isSuperAdmin = staff.role === "super_admin";
    const [placRes, depRes, quoteRes, revRes] = await Promise.all([
      apiFetchPlacardReminders().catch(() => ({ ok: false, reminders: [] })),
      apiFetchDepartureReminders().catch(() => ({ ok: false, reminders: [] })),
      apiFetchQuoteAlerts().catch(() => ({ ok: false, alerts: [] })),
      isSuperAdmin
        ? apiFetchPendingTestimonials().catch(() => ({ testimonials: [], pendingCount: 0 }))
        : Promise.resolve({ testimonials: [], pendingCount: 0 }),
    ]);

    const next: ActionRemindersData = {
      placards: Array.isArray(placRes.reminders) ? placRes.reminders : [],
      departures: Array.isArray(depRes.reminders) ? depRes.reminders : [],
      quotes: Array.isArray(quoteRes.alerts) ? quoteRes.alerts : [],
      reviews: isSuperAdmin && Array.isArray(revRes.testimonials) ? revRes.testimonials : [],
    };
    setReminders(next);

    const total =
      next.placards.length + next.departures.length + next.quotes.length + next.reviews.length;
    if (total > 0 && !autoOpenedOnceRef.current) {
      autoOpenedOnceRef.current = true;
      setRemindersOpen(true);
    }
  }, [staff, biometricLocked]);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [res] = await Promise.all([apiFetchTrips(), loadReminders()]);
      setTrips(Array.isArray(res.trips) ? res.trips : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load journeys.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadReminders]);

  useEffect(() => {
    void load();
  }, [load]);

  const { buckets, counts, activeTotal } = useMemo(() => {
    const todayIso = new Date().toLocaleDateString("en-CA", {
      timeZone: "Asia/Kolkata",
    });
    const grouped: Record<TripBucketFilter, TripListItem[]> = {
      enquiries: [],
      planning: [],
      confirmed: [],
      travel: [],
      on_hold: [],
      complete: [],
      lost_cancelled: [],
    };
    for (const t of trips) {
      const b = classifyTripBucket(t, todayIso);
      if (b !== "archived") {
        grouped[b].push(t);
      }
    }
    const nextCounts = {
      enquiries: grouped.enquiries.length,
      planning: grouped.planning.length,
      confirmed: grouped.confirmed.length,
      travel: grouped.travel.length,
      on_hold: grouped.on_hold.length,
      complete: grouped.complete.length,
      lost_cancelled: grouped.lost_cancelled.length,
    };
    return {
      buckets: grouped,
      counts: nextCounts,
      activeTotal:
        nextCounts.enquiries +
        nextCounts.planning +
        nextCounts.confirmed +
        nextCounts.travel,
    };
  }, [trips]);

  const filteredTrips = buckets[bucketFilter];

  const totalDueReminders =
    reminders.placards.length +
    reminders.departures.length +
    reminders.quotes.length +
    reminders.reviews.length;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Operations &amp; Trips</Text>
          <Text style={[styles.sub, { color: colors.textMuted }]}>
            {staff?.fullName || "Advisor"} · {staff?.role?.replace("_", " ")}
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => {
              setCreateErr(null);
              setNewOpen(true);
            }}
            style={[styles.newBtn, { backgroundColor: colors.accentGold }]}
          >
            <Text style={[styles.newBtnTxt, { color: colors.accentText }]}>+ New</Text>
          </Pressable>
          <View style={[styles.countPill, { backgroundColor: colors.warningBg, borderColor: colors.accentGold }]}>
            <Text style={[styles.countText, { color: colors.accentGold }]}>{activeTotal} Active</Text>
          </View>
        </View>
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
              { id: "enquiries", label: `Enquiries (${counts.enquiries})` },
              { id: "planning", label: `Planning (${counts.planning})` },
              { id: "confirmed", label: `Confirmed (${counts.confirmed})` },
              { id: "travel", label: `In Travel (${counts.travel})` },
              { id: "on_hold", label: `On Hold (${counts.on_hold})` },
              { id: "complete", label: `Complete (${counts.complete})` },
              { id: "lost_cancelled", label: `Lost/Cancelled (${counts.lost_cancelled})` },
            ] as Array<{ id: TripBucketFilter; label: string }>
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

      {totalDueReminders > 0 && !bannerDismissed && (
        <View
          style={[
            styles.reminderBanner,
            { backgroundColor: colors.warningBg, borderColor: colors.accentGold },
          ]}
        >
          <Pressable
            onPress={() => setRemindersOpen(true)}
            style={styles.reminderBannerMain}
          >
            <Text style={[styles.reminderBannerTxt, { color: colors.accentGold }]}>
              🔔 {totalDueReminders} Action {totalDueReminders === 1 ? "Reminder" : "Reminders"} Due · Tap to Review
            </Text>
          </Pressable>
          <Pressable onPress={() => setBannerDismissed(true)} style={styles.reminderDismiss}>
            <Text style={[styles.reminderDismissTxt, { color: colors.textMuted }]}>✕</Text>
          </Pressable>
        </View>
      )}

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
          data={filteredTrips}
          keyExtractor={(item) => item.id}
          style={styles.listFlex}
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
                {EMPTY_BUCKET_COPY[bucketFilter]}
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
                  {item.dealStage}
                  {item.tripStatus ? ` · ${item.tripStatus}` : ""} · {item.durationLabel} · Prob{" "}
                  {item.bookingProbability}%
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

      <ActionRemindersModal
        visible={remindersOpen}
        role={staff?.role || "desk_user"}
        data={reminders}
        onClose={() => setRemindersOpen(false)}
        onOpenTrip={(tripId) => router.push(`/(tabs)/trips/${tripId}`)}
        onRefresh={loadReminders}
      />

      <Modal
        visible={newOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setNewOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={styles.modalHeader}>
              <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>New Journey Enquiry</Text>
              <Pressable onPress={() => setNewOpen(false)}>
                <Text style={[styles.modalClose, { color: colors.textMuted }]}>✕</Text>
              </Pressable>
            </View>

            {createErr && (
              <View style={[styles.errBox, { margin: 0, backgroundColor: colors.dangerBg, borderColor: colors.danger }]}>
                <Text style={[styles.errText, { color: colors.danger }]}>{createErr}</Text>
              </View>
            )}

            <TextInput
              value={newDest}
              onChangeText={setNewDest}
              placeholder="Destination (e.g. Kerala, Kashmir, Bali)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
            />
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="Traveller full name (optional)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
            />
            <TextInput
              value={newMobile}
              onChangeText={setNewMobile}
              keyboardType="phone-pad"
              placeholder="Traveller mobile (optional)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
            />

            <View style={styles.scopeRow}>
              {(["Domestic", "International"] as const).map((sc) => {
                const active = newScope === sc;
                return (
                  <Pressable
                    key={sc}
                    onPress={() => setNewScope(sc)}
                    style={[
                      styles.scopeChip,
                      {
                        borderColor: active ? colors.accentGold : colors.border,
                        backgroundColor: active ? colors.accentGold : colors.surfaceElevated,
                      },
                    ]}
                  >
                    <Text style={[styles.scopeTxt, { color: active ? colors.accentText : colors.textSecondary }]}>
                      {sc}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <TextInput
              value={newNotes}
              onChangeText={setNewNotes}
              multiline
              placeholder="Initial enquiry notes (optional)"
              placeholderTextColor={colors.textMuted}
              style={[styles.input, styles.notesInput, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
            />

            <Pressable
              disabled={creating}
              onPress={async () => {
                if (!newDest.trim()) {
                  setCreateErr("Destination is required.");
                  return;
                }
                setCreating(true);
                setCreateErr(null);
                try {
                  await apiCreateTrip({
                    destination: newDest.trim(),
                    primaryName: newName.trim() || undefined,
                    primaryMobile: newMobile.trim() || undefined,
                    tripScope: newScope,
                    notes: newNotes.trim() || undefined,
                  });
                  setNewDest("");
                  setNewName("");
                  setNewMobile("");
                  setNewNotes("");
                  setNewOpen(false);
                  setBucketFilter("enquiries");
                  await load();
                } catch (err: unknown) {
                  setCreateErr(err instanceof Error ? err.message : "Failed to create journey.");
                } finally {
                  setCreating(false);
                }
              }}
              style={[styles.createBtn, { backgroundColor: colors.accentGold }]}
            >
              <Text style={[styles.createBtnTxt, { color: colors.accentText }]}>
                {creating ? "Creating..." : "Create Journey"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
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
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  newBtn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  newBtnTxt: { fontSize: 11, fontWeight: "800" },
  countPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  countText: { fontSize: 11, fontWeight: "700" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  modalCard: {
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { fontSize: 16, fontWeight: "800" },
  modalClose: { fontSize: 18, fontWeight: "700", padding: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  notesInput: { minHeight: 68, textAlignVertical: "top" },
  scopeRow: { flexDirection: "row", gap: 8 },
  scopeChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 7 },
  scopeTxt: { fontSize: 12, fontWeight: "700" },
  createBtn: { borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 4 },
  createBtnTxt: { fontSize: 14, fontWeight: "800" },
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
    paddingVertical: 8,
    minHeight: 34,
    justifyContent: "center",
    alignItems: "center",
  },
  filterChipTxt: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    includeFontPadding: false,
    textAlignVertical: "center",
  },
  listFlex: { flex: 1 },
  reminderBanner: {
    flexDirection: "row",
    alignItems: "center",
    marginHorizontal: 16,
    marginTop: 12,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  reminderBannerMain: { flex: 1 },
  reminderBannerTxt: { fontSize: 12, fontWeight: "800" },
  reminderDismiss: { paddingLeft: 10, paddingVertical: 2 },
  reminderDismissTxt: { fontSize: 13, fontWeight: "700" },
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
