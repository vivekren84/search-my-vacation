import React, { useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSmvTheme } from "@/src/theme/tokens";
import {
  apiActionDepartureReminder,
  apiActionPlacardReminder,
  apiActionQuoteAlert,
  apiModerateTestimonial,
  type DueDepartureReminderItem,
  type DuePlacardReminderItem,
  type PendingTestimonialItem,
  type QuoteAlertItem,
} from "@/src/lib/api";

type ReminderTab = "placards" | "departures" | "quotes" | "reviews";

const PROB_OPTIONS = [20, 40, 60, 80, 100] as const;

export interface ActionRemindersData {
  placards: DuePlacardReminderItem[];
  departures: DueDepartureReminderItem[];
  quotes: QuoteAlertItem[];
  reviews: PendingTestimonialItem[];
}

interface ActionRemindersModalProps {
  visible: boolean;
  role: string;
  data: ActionRemindersData;
  onClose: () => void;
  onOpenTrip: (tripId: string) => void;
  onRefresh: () => Promise<void>;
}

export function ActionRemindersModal({
  visible,
  role,
  data,
  onClose,
  onOpenTrip,
  onRefresh,
}: ActionRemindersModalProps) {
  const { colors } = useSmvTheme();
  const isSuperAdmin = role === "super_admin";
  const isDeskUser = role === "desk_user";

  const [tab, setTab] = useState<ReminderTab>("placards");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runAction = async (key: string, fn: () => Promise<unknown>) => {
    setError(null);
    setBusyKey(key);
    try {
      await fn();
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusyKey(null);
    }
  };

  const tabs: Array<{ id: ReminderTab; label: string; count: number }> = [
    { id: "placards", label: "Placards", count: data.placards.length },
    { id: "departures", label: "Departures", count: data.departures.length },
    { id: "quotes", label: "Quotes", count: data.quotes.length },
  ];
  if (isSuperAdmin) {
    tabs.push({ id: "reviews", label: "Reviews", count: data.reviews.length });
  }

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.background, borderColor: colors.border },
          ]}
        >
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View>
              <Text style={[styles.title, { color: colors.textPrimary }]}>Action Reminders</Text>
              {isDeskUser && (
                <Text style={[styles.readOnlyNote, { color: colors.accentGold }]}>
                  View only · Mutations require Privilege User+
                </Text>
              )}
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={[styles.closeTxt, { color: colors.textMuted }]}>Close</Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.tabRow, { borderBottomColor: colors.border }]}
          >
            {tabs.map((t) => {
              const active = tab === t.id;
              return (
                <Pressable
                  key={t.id}
                  onPress={() => {
                    setTab(t.id);
                    setError(null);
                  }}
                  style={[
                    styles.tabPill,
                    {
                      borderColor: active ? colors.accentGold : colors.border,
                      backgroundColor: active ? colors.accentGold : colors.surface,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tabTxt,
                      { color: active ? colors.accentText : colors.textSecondary },
                    ]}
                  >
                    {t.label} ({t.count})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {error && (
            <View style={[styles.errBox, { backgroundColor: colors.dangerBg, borderColor: colors.danger }]}>
              <Text style={[styles.errTxt, { color: colors.danger }]}>{error}</Text>
            </View>
          )}

          <ScrollView contentContainerStyle={styles.body}>
            {tab === "placards" &&
              (data.placards.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                  No T-2 placard reminders due.
                </Text>
              ) : (
                data.placards.map((item) => (
                  <View
                    key={item.tripId}
                    style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  >
                    <View style={styles.cardHead}>
                      <Text style={[styles.ref, { color: colors.accentGold }]}>
                        {item.dealReferenceId} · {item.destination}
                      </Text>
                      {isDeskUser && (
                        <Text style={[styles.viewBadge, { color: colors.textMuted }]}>View only</Text>
                      )}
                    </View>
                    <Text style={[styles.client, { color: colors.textPrimary }]}>
                      {item.customerName}
                    </Text>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      Start: {item.startDate} · Owner: {item.leadOwnerName}
                    </Text>
                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() => {
                          onClose();
                          onOpenTrip(item.tripId);
                        }}
                        style={[styles.btnOutline, { borderColor: colors.border }]}
                      >
                        <Text style={[styles.btnTxt, { color: colors.textPrimary }]}>Open Trip</Text>
                      </Pressable>
                      {!isDeskUser && (
                        <>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`placard-sent-${item.tripId}`, () =>
                                apiActionPlacardReminder(item.tripId, "sent")
                              )
                            }
                            style={[styles.btnSolid, { backgroundColor: colors.success }]}
                          >
                            <Text style={[styles.btnTxt, { color: "#FFFFFF" }]}>Yes, Sent</Text>
                          </Pressable>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`placard-snooze-${item.tripId}`, () =>
                                apiActionPlacardReminder(item.tripId, "snooze")
                              )
                            }
                            style={[styles.btnOutline, { borderColor: colors.accentGold }]}
                          >
                            <Text style={[styles.btnTxt, { color: colors.accentGold }]}>Snooze 3h</Text>
                          </Pressable>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`placard-na-${item.tripId}`, () =>
                                apiActionPlacardReminder(item.tripId, "na")
                              )
                            }
                            style={[styles.btnOutline, { borderColor: colors.border }]}
                          >
                            <Text style={[styles.btnTxt, { color: colors.textMuted }]}>N/A</Text>
                          </Pressable>
                        </>
                      )}
                    </View>
                  </View>
                ))
              ))}

            {tab === "departures" &&
              (data.departures.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                  No departure check reminders due.
                </Text>
              ) : (
                data.departures.map((item) => (
                  <View
                    key={item.tripId}
                    style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  >
                    <View style={styles.cardHead}>
                      <Text style={[styles.ref, { color: colors.accentGold }]}>
                        {item.dealReferenceId} · {item.destination}
                      </Text>
                      {isDeskUser && (
                        <Text style={[styles.viewBadge, { color: colors.textMuted }]}>View only</Text>
                      )}
                    </View>
                    <Text style={[styles.client, { color: colors.textPrimary }]}>
                      {item.customerName}
                    </Text>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      End: {item.endDate} · Owner: {item.leadOwnerName}
                    </Text>
                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() => {
                          onClose();
                          onOpenTrip(item.tripId);
                        }}
                        style={[styles.btnOutline, { borderColor: colors.border }]}
                      >
                        <Text style={[styles.btnTxt, { color: colors.textPrimary }]}>Open Trip</Text>
                      </Pressable>
                      {!isDeskUser && (
                        <>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`dep-done-${item.tripId}`, () =>
                                apiActionDepartureReminder(item.tripId, "departed")
                              )
                            }
                            style={[styles.btnSolid, { backgroundColor: colors.success }]}
                          >
                            <Text style={[styles.btnTxt, { color: "#FFFFFF" }]}>Departed</Text>
                          </Pressable>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`dep-snooze-${item.tripId}`, () =>
                                apiActionDepartureReminder(item.tripId, "snooze")
                              )
                            }
                            style={[styles.btnOutline, { borderColor: colors.accentGold }]}
                          >
                            <Text style={[styles.btnTxt, { color: colors.accentGold }]}>Snooze 3h</Text>
                          </Pressable>
                        </>
                      )}
                    </View>
                  </View>
                ))
              ))}

            {tab === "quotes" &&
              (data.quotes.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                  No quote alerts due.
                </Text>
              ) : (
                data.quotes.map((item) => (
                  <View
                    key={item.alertKey}
                    style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  >
                    <View style={styles.cardHead}>
                      <Text style={[styles.ref, { color: colors.accentGold }]}>
                        {item.kind.toUpperCase()} · {item.dealReferenceId}
                      </Text>
                      {isDeskUser && (
                        <Text style={[styles.viewBadge, { color: colors.textMuted }]}>View only</Text>
                      )}
                    </View>
                    <Text style={[styles.client, { color: colors.textPrimary }]}>
                      {item.customerName} · {item.destination}
                    </Text>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      Owner: {item.leadOwnerName} · Prob: {item.bookingProbability}%
                    </Text>
                    <View style={styles.actionRow}>
                      <Pressable
                        onPress={() => {
                          onClose();
                          onOpenTrip(item.tripId);
                        }}
                        style={[styles.btnOutline, { borderColor: colors.border }]}
                      >
                        <Text style={[styles.btnTxt, { color: colors.textPrimary }]}>Open Trip</Text>
                      </Pressable>
                      {!isDeskUser && item.kind === "quote_45d" && (
                        <>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`q45-done-${item.tripId}`, () =>
                                apiActionQuoteAlert({
                                  tripId: item.tripId,
                                  action: "done_45d",
                                  confirmedBooking: true,
                                })
                              )
                            }
                            style={[styles.btnSolid, { backgroundColor: colors.success }]}
                          >
                            <Text style={[styles.btnTxt, { color: "#FFFFFF" }]}>Confirm Booked</Text>
                          </Pressable>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`q45-snz-${item.tripId}`, () =>
                                apiActionQuoteAlert({ tripId: item.tripId, action: "snooze_45d" })
                              )
                            }
                            style={[styles.btnOutline, { borderColor: colors.accentGold }]}
                          >
                            <Text style={[styles.btnTxt, { color: colors.accentGold }]}>Snooze 24h</Text>
                          </Pressable>
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`q45-lost-${item.tripId}`, () =>
                                apiActionQuoteAlert({ tripId: item.tripId, action: "mark_lost" })
                              )
                            }
                            style={[styles.btnOutline, { borderColor: colors.danger }]}
                          >
                            <Text style={[styles.btnTxt, { color: colors.danger }]}>Lost</Text>
                          </Pressable>
                        </>
                      )}
                      {!isDeskUser && item.kind === "zero_cost" && (
                        <Pressable
                          disabled={busyKey !== null}
                          onPress={() =>
                            void runAction(`zc-snz-${item.tripId}`, () =>
                              apiActionQuoteAlert({ tripId: item.tripId, action: "snooze_zero_cost" })
                            )
                          }
                          style={[styles.btnOutline, { borderColor: colors.accentGold }]}
                        >
                          <Text style={[styles.btnTxt, { color: colors.accentGold }]}>Snooze 24h</Text>
                        </Pressable>
                      )}
                      {!isDeskUser && item.kind === "prob_unset" && (
                        <>
                          {PROB_OPTIONS.map((p) => (
                            <Pressable
                              key={p}
                              disabled={busyKey !== null}
                              onPress={() =>
                                void runAction(`prob-${item.tripId}-${p}`, () =>
                                  apiActionQuoteAlert({
                                    tripId: item.tripId,
                                    action: "set_probability",
                                    bookingProbability: p,
                                  })
                                )
                              }
                              style={[styles.btnOutline, { borderColor: colors.accentGold }]}
                            >
                              <Text style={[styles.btnTxt, { color: colors.accentGold }]}>{p}%</Text>
                            </Pressable>
                          ))}
                          <Pressable
                            disabled={busyKey !== null}
                            onPress={() =>
                              void runAction(`ack-${item.tripId}`, () =>
                                apiActionQuoteAlert({ tripId: item.tripId, action: "ack_prob_unset" })
                              )
                            }
                            style={[styles.btnOutline, { borderColor: colors.border }]}
                          >
                            <Text style={[styles.btnTxt, { color: colors.textMuted }]}>Ack</Text>
                          </Pressable>
                        </>
                      )}
                    </View>
                  </View>
                ))
              ))}

            {tab === "reviews" &&
              isSuperAdmin &&
              (data.reviews.length === 0 ? (
                <Text style={[styles.empty, { color: colors.textMuted }]}>
                  No pending reviews to moderate.
                </Text>
              ) : (
                data.reviews.map((rev) => (
                  <View
                    key={rev.id}
                    style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  >
                    <Text style={[styles.ref, { color: colors.accentGold }]}>
                      {rev.source.replace("_", " ").toUpperCase()} · {rev.rating}★
                    </Text>
                    <Text style={[styles.client, { color: colors.textPrimary }]}>
                      {rev.author_name}
                    </Text>
                    <Text style={[styles.meta, { color: colors.textMuted }]}>
                      {rev.published_text || rev.review_text}
                    </Text>
                    <View style={styles.actionRow}>
                      <Pressable
                        disabled={busyKey !== null}
                        onPress={() =>
                          void runAction(`rev-ok-${rev.id}`, () =>
                            apiModerateTestimonial({ id: rev.id, status: "approved" })
                          )
                        }
                        style={[styles.btnSolid, { backgroundColor: colors.success }]}
                      >
                        <Text style={[styles.btnTxt, { color: "#FFFFFF" }]}>Approve</Text>
                      </Pressable>
                      <Pressable
                        disabled={busyKey !== null}
                        onPress={() =>
                          void runAction(`rev-rej-${rev.id}`, () =>
                            apiModerateTestimonial({ id: rev.id, status: "rejected" })
                          )
                        }
                        style={[styles.btnOutline, { borderColor: colors.danger }]}
                      >
                        <Text style={[styles.btnTxt, { color: colors.danger }]}>Reject</Text>
                      </Pressable>
                    </View>
                  </View>
                ))
              ))}
            {busyKey && <ActivityIndicator size="small" color={colors.accentGold} />}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(9, 9, 11, 0.72)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "86%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
  },
  title: { fontSize: 17, fontWeight: "800" },
  readOnlyNote: { fontSize: 11, fontWeight: "600", marginTop: 2 },
  closeBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  closeTxt: { fontSize: 13, fontWeight: "700" },
  tabRow: { paddingHorizontal: 14, paddingVertical: 10, gap: 8, borderBottomWidth: 1 },
  tabPill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  tabTxt: { fontSize: 11, fontWeight: "800" },
  errBox: { marginHorizontal: 16, marginTop: 10, borderWidth: 1, borderRadius: 10, padding: 10 },
  errTxt: { fontSize: 12, fontWeight: "600" },
  body: { padding: 16, gap: 12 },
  empty: { textAlign: "center", fontSize: 13, paddingVertical: 20 },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  cardHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  ref: { fontSize: 11, fontWeight: "800" },
  viewBadge: { fontSize: 10, fontWeight: "700" },
  client: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 12, lineHeight: 17 },
  actionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 6 },
  btnSolid: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  btnOutline: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  btnTxt: { fontSize: 11, fontWeight: "700" },
});
