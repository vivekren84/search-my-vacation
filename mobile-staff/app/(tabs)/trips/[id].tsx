import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSmvTheme } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";
import {
  apiAddTripBooking,
  apiAddTripPayment,
  apiFetchTripDetail,
  apiPatchTrip,
  apiVerifyTripPayment,
} from "@/src/lib/api";

type DetailTab = "overview" | "bookings" | "payments" | "timeline";

const DEAL_STAGE_OPTIONS = [
  "New Enquiry",
  "Planning",
  "Proposal Sent",
  "Booked/Won",
  "On Hold",
  "Lost",
];

const TRIP_STATUS_OPTIONS = [
  "To Start",
  "In Progress",
  "In Travel",
  "Complete",
  "On Hold",
  "Cancelled",
];

const BOOKING_TYPES = ["Stay", "Transport/Cab", "Flight/Rail", "Activity", "Visa/Insurance"];
const PAYMENT_MODES: Array<"UPI" | "NEFT/IMPS" | "Card" | "Payment Gateway" | "Cash"> = [
  "UPI",
  "NEFT/IMPS",
  "Card",
  "Payment Gateway",
  "Cash",
];

function fmtInr(v: unknown): string {
  const num = Number(v ?? 0);
  return `₹${Number.isFinite(num) ? Math.round(num).toLocaleString("en-IN") : "0"}`;
}

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useSmvTheme();
  const { staff } = useAuth();

  const [tab, setTab] = useState<DetailTab>("overview");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof apiFetchTripDetail>> | null>(null);

  // Overview editor state
  const [editStage, setEditStage] = useState("");
  const [editStatus, setEditStatus] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Add booking form
  const [showAddBooking, setShowAddBooking] = useState(false);
  const [bookingType, setBookingType] = useState("Stay");
  const [bookingTitle, setBookingTitle] = useState("");
  const [bookingVendor, setBookingVendor] = useState("");
  const [bookingRef, setBookingRef] = useState("");

  // Add payment form
  const [showAddPayment, setShowAddPayment] = useState(false);
  const [trancheLabel, setTrancheLabel] = useState("");
  const [amountInr, setAmountInr] = useState("");
  const [paymentMode, setPaymentMode] = useState<"UPI" | "NEFT/IMPS" | "Card" | "Payment Gateway" | "Cash">("UPI");
  const [transactionRef, setTransactionRef] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    setError(null);
    try {
      const res = await apiFetchTripDetail(id);
      setDetail(res);
      setEditStage(String(res.trip?.deal_stage || "New Enquiry"));
      setEditStatus(String(res.trip?.trip_status || "To Start"));
      setEditNotes(String(res.trip?.notes || ""));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load journey.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const trip = detail?.trip;
  const customer = detail?.customer;
  const bookings = Array.isArray(detail?.bookings) ? detail.bookings : [];
  const payments = Array.isArray(detail?.payments) ? detail.payments : [];
  const events = Array.isArray(detail?.events) ? detail.events : [];

  const isUnassigned = !trip?.lead_owner_id;
  const isDeskReadOnly =
    staff?.role === "desk_user" &&
    Boolean(trip?.lead_owner_id) &&
    trip?.lead_owner_id !== staff?.userId;
  const canMutate = Boolean(trip && !isDeskReadOnly);
  const canVerifyPayments =
    staff?.role === "privilege_user" ||
    staff?.role === "administrator" ||
    staff?.role === "super_admin";

  const handleClaimTrip = async () => {
    if (!trip || !staff?.userId || busyAction) return;
    setBusyAction(true);
    setError(null);
    setFeedback(null);
    try {
      await apiPatchTrip({ id: String(trip.id), leadOwnerId: staff.userId });
      setFeedback("Journey assigned to you.");
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to claim journey.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveOverview = async () => {
    if (!trip || !canMutate || busyAction) return;
    setBusyAction(true);
    setError(null);
    setFeedback(null);
    try {
      await apiPatchTrip({
        id: String(trip.id),
        dealStage: editStage,
        tripStatus: editStatus,
        notes: editNotes,
      });
      setFeedback("Journey updated.");
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update journey.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddBooking = async () => {
    if (!trip || !canMutate || busyAction) return;
    if (!bookingTitle.trim()) {
      setError("Client-facing allocation title is required.");
      return;
    }
    setBusyAction(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiAddTripBooking(String(trip.id), {
        bookingType,
        clientFacingTitle: bookingTitle.trim(),
        internalVendorDmc: bookingVendor.trim() || undefined,
        confirmationRef: bookingRef.trim() || undefined,
      });
      setBookingTitle("");
      setBookingVendor("");
      setBookingRef("");
      setShowAddBooking(false);
      setFeedback(res.message || "Allocation added.");
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to add allocation.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleAddPayment = async () => {
    if (!trip || !canMutate || busyAction) return;
    const amt = Number(amountInr);
    if (!trancheLabel.trim() || !Number.isFinite(amt) || amt <= 0) {
      setError("Enter a tranche label and valid INR amount (> 0).");
      return;
    }
    setBusyAction(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiAddTripPayment(String(trip.id), {
        trancheLabel: trancheLabel.trim(),
        amountInr: amt,
        paymentMode,
        transactionRef: transactionRef.trim() || undefined,
      });
      setTrancheLabel("");
      setAmountInr("");
      setTransactionRef("");
      setShowAddPayment(false);
      setFeedback(res.message || "Payment recorded.");
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to record payment.");
    } finally {
      setBusyAction(false);
    }
  };

  const handleVerifyPayment = async (paymentId: string, decision: "Verified" | "Rejected") => {
    if (!trip || !canVerifyPayments || busyAction) return;
    setBusyAction(true);
    setError(null);
    setFeedback(null);
    try {
      await apiVerifyTripPayment(String(trip.id), { paymentId, decision });
      setFeedback(`Payment marked ${decision}.`);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to verify payment.");
    } finally {
      setBusyAction(false);
    }
  };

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

      {trip && (
        <View style={[styles.tabBar, { borderBottomColor: colors.border }]}>
          {(
            [
              { id: "overview", label: "Overview" },
              { id: "bookings", label: `Bookings (${bookings.length})` },
              { id: "payments", label: `Payments (${payments.length})` },
              { id: "timeline", label: `Timeline (${events.length})` },
            ] as Array<{ id: DetailTab; label: string }>
          ).map((t) => {
            const active = tab === t.id;
            return (
              <Pressable
                key={t.id}
                onPress={() => setTab(t.id)}
                style={[
                  styles.tabPill,
                  {
                    backgroundColor: active ? colors.accentGold : colors.surface,
                    borderColor: active ? colors.accentGold : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tabTxt,
                    { color: active ? colors.accentText : colors.textSecondary },
                  ]}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.accentGold} />
        </View>
      ) : !trip ? (
        <View style={styles.center}>
          <Text style={[styles.errText, { color: colors.danger }]}>
            {error || "Journey not found."}
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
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
        >
          {error && (
            <View style={[styles.banner, { backgroundColor: colors.dangerBg, borderColor: colors.danger }]}>
              <Text style={[styles.bannerText, { color: colors.danger }]}>{error}</Text>
            </View>
          )}
          {feedback && (
            <View style={[styles.banner, { backgroundColor: colors.successBg, borderColor: colors.success }]}>
              <Text style={[styles.bannerText, { color: colors.success }]}>{feedback}</Text>
            </View>
          )}

          {isDeskReadOnly && (
            <View style={[styles.banner, { backgroundColor: colors.warningBg, borderColor: colors.accentGold }]}>
              <Text style={[styles.bannerText, { color: colors.warning }]}>
                View-Only Mode: Assigned to another advisor (Rule A.3).
              </Text>
            </View>
          )}

          {isUnassigned && (
            <View
              style={[
                styles.claimCard,
                { backgroundColor: colors.warningBg, borderColor: colors.accentGold },
              ]}
            >
              <Text style={[styles.bannerText, { color: colors.accentGold, flex: 1 }]}>
                Unassigned enquiry — claim to own and edit.
              </Text>
              <Pressable
                onPress={() => void handleClaimTrip()}
                disabled={busyAction}
                style={[styles.claimBtn, { backgroundColor: colors.accentGold }]}
              >
                <Text style={[styles.claimBtnTxt, { color: colors.accentText }]}>
                  {busyAction ? "..." : "Assign to Me"}
                </Text>
              </Pressable>
            </View>
          )}

          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.dest, { color: colors.accentGold }]}>
              {String(trip.destination || "Destination")} · {String(trip.deal_stage || "")} ·{" "}
              {String(trip.trip_status || "To Start")}
            </Text>
            <Text style={[styles.client, { color: colors.textPrimary }]}>
              {String(customer?.primary_name || "Traveller")}
            </Text>
            <Text style={[styles.sub, { color: colors.textMuted }]}>
              {String(trip.start_date || "Dates flexible")} → {String(trip.end_date || "TBD")}
            </Text>
          </View>

          {tab === "overview" && (
            <>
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
                  Pipeline Stage &amp; Advisor Notes
                </Text>
                <Text style={[styles.fieldLbl, { color: colors.textMuted }]}>Deal Stage</Text>
                <View style={styles.chipWrap}>
                  {DEAL_STAGE_OPTIONS.map((opt) => {
                    const selected = editStage === opt;
                    return (
                      <Pressable
                        key={opt}
                        disabled={!canMutate || busyAction}
                        onPress={() => setEditStage(opt)}
                        style={[
                          styles.optChip,
                          {
                            borderColor: selected ? colors.accentGold : colors.border,
                            backgroundColor: selected ? colors.accentGold : colors.surfaceElevated,
                            opacity: canMutate ? 1 : 0.55,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.optChipTxt,
                            { color: selected ? colors.accentText : colors.textSecondary },
                          ]}
                        >
                          {opt}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.fieldLbl, { color: colors.textMuted }]}>Trip Status</Text>
                <View style={styles.chipWrap}>
                  {TRIP_STATUS_OPTIONS.map((opt) => {
                    const selected = editStatus === opt;
                    return (
                      <Pressable
                        key={opt}
                        disabled={!canMutate || busyAction}
                        onPress={() => setEditStatus(opt)}
                        style={[
                          styles.optChip,
                          {
                            borderColor: selected ? colors.accentGold : colors.border,
                            backgroundColor: selected ? colors.accentGold : colors.surfaceElevated,
                            opacity: canMutate ? 1 : 0.55,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.optChipTxt,
                            { color: selected ? colors.accentText : colors.textSecondary },
                          ]}
                        >
                          {opt}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={[styles.fieldLbl, { color: colors.textMuted }]}>Notes</Text>
                <TextInput
                  editable={canMutate && !busyAction}
                  multiline
                  value={editNotes}
                  onChangeText={setEditNotes}
                  placeholder="Advisory notes..."
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    styles.textArea,
                    {
                      color: colors.textPrimary,
                      backgroundColor: colors.surfaceElevated,
                      borderColor: colors.border,
                    },
                  ]}
                />

                {canMutate && (
                  <Pressable
                    onPress={() => void handleSaveOverview()}
                    disabled={busyAction}
                    style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
                  >
                    <Text style={[styles.primaryBtnTxt, { color: colors.accentText }]}>
                      {busyAction ? "Saving..." : "Save Stage & Notes"}
                    </Text>
                  </Pressable>
                )}
              </View>
            </>
          )}

          {tab === "bookings" && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.secHeader}>
                <Text style={[styles.secTitle, { color: colors.textSecondary }]}>
                  Allocations &amp; Bookings
                </Text>
                {canMutate && (
                  <Pressable
                    onPress={() => setShowAddBooking((v) => !v)}
                    style={[styles.smallBtn, { borderColor: colors.accentGold }]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: colors.accentGold }]}>
                      {showAddBooking ? "Cancel" : "+ Add Allocation"}
                    </Text>
                  </Pressable>
                )}
              </View>

              {showAddBooking && canMutate && (
                <View style={[styles.formBox, { borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}>
                  <View style={styles.chipWrap}>
                    {BOOKING_TYPES.map((bt) => {
                      const active = bookingType === bt;
                      return (
                        <Pressable
                          key={bt}
                          onPress={() => setBookingType(bt)}
                          style={[
                            styles.optChip,
                            {
                              borderColor: active ? colors.accentGold : colors.border,
                              backgroundColor: active ? colors.accentGold : colors.surface,
                            },
                          ]}
                        >
                          <Text style={[styles.optChipTxt, { color: active ? colors.accentText : colors.textSecondary }]}>
                            {bt}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    value={bookingTitle}
                    onChangeText={setBookingTitle}
                    placeholder="Client-facing title (e.g. Taj Lake Palace)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface }]}
                  />
                  <TextInput
                    value={bookingVendor}
                    onChangeText={setBookingVendor}
                    placeholder="Internal vendor / DMC (optional)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface }]}
                  />
                  <TextInput
                    value={bookingRef}
                    onChangeText={setBookingRef}
                    placeholder="Confirmation reference (optional)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface }]}
                  />
                  <Pressable
                    onPress={() => void handleAddBooking()}
                    disabled={busyAction}
                    style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
                  >
                    <Text style={[styles.primaryBtnTxt, { color: colors.accentText }]}>
                      {busyAction ? "Adding..." : "Save Allocation"}
                    </Text>
                  </Pressable>
                </View>
              )}

              {bookings.length === 0 ? (
                <Text style={[styles.sub, { color: colors.textMuted }]}>No allocations logged yet.</Text>
              ) : (
                bookings.map((b, idx) => (
                  <View
                    key={String(b.id || idx)}
                    style={[styles.itemRow, { borderTopColor: colors.border }]}
                  >
                    <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                      {String(b.booking_type || "Item")}: {String(b.client_facing_title || "Untitled")}
                    </Text>
                    <Text style={[styles.sub, { color: colors.textMuted }]}>
                      Status: {String(b.booking_status || "Pending")}
                      {b.confirmation_ref ? ` · Ref ${String(b.confirmation_ref)}` : ""}
                      {b.internal_vendor_dmc ? ` · ${String(b.internal_vendor_dmc)}` : ""}
                    </Text>
                  </View>
                ))
              )}
            </View>
          )}

          {tab === "payments" && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <View style={styles.secHeader}>
                <Text style={[styles.secTitle, { color: colors.textSecondary }]}>
                  Payment Tranches
                </Text>
                {canMutate && (
                  <Pressable
                    onPress={() => setShowAddPayment((v) => !v)}
                    style={[styles.smallBtn, { borderColor: colors.accentGold }]}
                  >
                    <Text style={[styles.smallBtnTxt, { color: colors.accentGold }]}>
                      {showAddPayment ? "Cancel" : "+ Record Payment"}
                    </Text>
                  </Pressable>
                )}
              </View>

              {showAddPayment && canMutate && (
                <View style={[styles.formBox, { borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}>
                  <TextInput
                    value={trancheLabel}
                    onChangeText={setTrancheLabel}
                    placeholder="Tranche label (e.g. Booking Advance)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface }]}
                  />
                  <TextInput
                    value={amountInr}
                    onChangeText={setAmountInr}
                    keyboardType="numeric"
                    placeholder="Amount in INR"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface }]}
                  />
                  <View style={styles.chipWrap}>
                    {PAYMENT_MODES.map((m) => {
                      const active = paymentMode === m;
                      return (
                        <Pressable
                          key={m}
                          onPress={() => setPaymentMode(m)}
                          style={[
                            styles.optChip,
                            {
                              borderColor: active ? colors.accentGold : colors.border,
                              backgroundColor: active ? colors.accentGold : colors.surface,
                            },
                          ]}
                        >
                          <Text style={[styles.optChipTxt, { color: active ? colors.accentText : colors.textSecondary }]}>
                            {m}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  <TextInput
                    value={transactionRef}
                    onChangeText={setTransactionRef}
                    placeholder="UTR / Transaction Ref (optional)"
                    placeholderTextColor={colors.textMuted}
                    style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surface }]}
                  />
                  <Pressable
                    onPress={() => void handleAddPayment()}
                    disabled={busyAction}
                    style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
                  >
                    <Text style={[styles.primaryBtnTxt, { color: colors.accentText }]}>
                      {busyAction
                        ? "Recording..."
                        : canVerifyPayments
                          ? "Record & Verify"
                          : "Submit for Verification"}
                    </Text>
                  </Pressable>
                </View>
              )}

              {payments.length === 0 ? (
                <Text style={[styles.sub, { color: colors.textMuted }]}>No payment tranches logged yet.</Text>
              ) : (
                payments.map((p, idx) => {
                  const status = String(p.verification_status || "Pending Verification");
                  const isPending = status === "Pending Verification";
                  return (
                    <View
                      key={String(p.id || idx)}
                      style={[styles.itemRow, { borderTopColor: colors.border }]}
                    >
                      <View style={styles.row}>
                        <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                          {String(p.tranche_label || "Tranche")}
                        </Text>
                        <Text style={[styles.val, { color: colors.accentGold }]}>
                          {fmtInr(p.amount_inr)}
                        </Text>
                      </View>
                      <Text style={[styles.sub, { color: colors.textMuted }]}>
                        {String(p.payment_mode || "Mode")} · {status}
                        {p.transaction_ref ? ` · Ref ${String(p.transaction_ref)}` : ""}
                      </Text>
                      {isPending && canVerifyPayments && (
                        <View style={styles.actionRow}>
                          <Pressable
                            onPress={() => void handleVerifyPayment(String(p.id), "Verified")}
                            disabled={busyAction}
                            style={[styles.smallBtn, { borderColor: colors.success, backgroundColor: colors.successBg }]}
                          >
                            <Text style={[styles.smallBtnTxt, { color: colors.success }]}>Verify</Text>
                          </Pressable>
                          <Pressable
                            onPress={() => void handleVerifyPayment(String(p.id), "Rejected")}
                            disabled={busyAction}
                            style={[styles.smallBtn, { borderColor: colors.danger, backgroundColor: colors.dangerBg }]}
                          >
                            <Text style={[styles.smallBtnTxt, { color: colors.danger }]}>Reject</Text>
                          </Pressable>
                        </View>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          )}

          {tab === "timeline" && (
            <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text style={[styles.secTitle, { color: colors.textSecondary }]}>
                Activity Timeline
              </Text>
              {events.length === 0 ? (
                <Text style={[styles.sub, { color: colors.textMuted }]}>No timeline events yet.</Text>
              ) : (
                events.map((ev, idx) => (
                  <View
                    key={String(ev.id || idx)}
                    style={[styles.itemRow, { borderTopColor: colors.border }]}
                  >
                    <Text style={[styles.itemTitle, { color: colors.textPrimary }]}>
                      {String(ev.event_type || "EVENT").replace(/_/g, " ")}
                    </Text>
                    <Text style={[styles.sub, { color: colors.textMuted }]}>
                      {String(ev.actor_name || "System")} ·{" "}
                      {ev.created_at ? String(ev.created_at).slice(0, 16).replace("T", " ") : ""}
                    </Text>
                    {ev.comment ? (
                      <Text style={[styles.commentTxt, { color: colors.textSecondary }]}>
                        {String(ev.comment)}
                      </Text>
                    ) : null}
                  </View>
                ))
              )}
            </View>
          )}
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
  tabBar: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  tabPill: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tabTxt: { fontSize: 11, fontWeight: "700" },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 24 },
  errText: { fontSize: 13, fontWeight: "600", textAlign: "center" },
  scroll: { padding: 16, gap: 12 },
  banner: { borderWidth: 1, borderRadius: 12, padding: 10 },
  bannerText: { fontSize: 12, fontWeight: "700" },
  claimCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  claimBtn: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  claimBtnTxt: { fontSize: 12, fontWeight: "800" },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  dest: { fontSize: 12, fontWeight: "800" },
  client: { fontSize: 18, fontWeight: "700" },
  sub: { fontSize: 12 },
  secHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  secTitle: { fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 0.8 },
  fieldLbl: { fontSize: 11, fontWeight: "700", marginTop: 4 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  optChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  optChipTxt: { fontSize: 11, fontWeight: "700" },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  textArea: { minHeight: 72, textAlignVertical: "top" },
  primaryBtn: { borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 4 },
  primaryBtnTxt: { fontSize: 13, fontWeight: "800" },
  smallBtn: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  smallBtnTxt: { fontSize: 11, fontWeight: "700" },
  formBox: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  itemRow: { borderTopWidth: 1, paddingTop: 10, marginTop: 4, gap: 4 },
  itemTitle: { fontSize: 13, fontWeight: "700" },
  actionRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  commentTxt: { fontSize: 12, marginTop: 2 },
  row: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 3 },
  lbl: { fontSize: 13 },
  val: { fontSize: 13, fontWeight: "700" },
});
