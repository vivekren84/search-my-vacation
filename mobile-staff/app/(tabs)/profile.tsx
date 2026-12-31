import React, { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSmvTheme, type ThemePreference } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";

function formatSyncTime(iso: string | null): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Never";
  return d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
}

export default function ProfileScreen() {
  const { colors, preference, setPreference } = useSmvTheme();
  const {
    staff,
    biometricEnabled,
    biometricAvailable,
    biometricNote,
    pushStatus,
    toggleBiometrics,
    refreshPushToken,
    lockApp,
    signOut,
  } = useAuth();

  const [locking, setLocking] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const authActionBusy = locking || signingOut;

  const handleLockApp = async () => {
    if (authActionBusy) return;
    setLocking(true);
    try {
      await lockApp();
    } finally {
      setLocking(false);
    }
  };

  const handleSignOut = async () => {
    if (authActionBusy) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>My Profile</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.name, { color: colors.textPrimary }]}>{staff?.fullName || "Portal Staff"}</Text>
          <Text style={[styles.meta, { color: colors.textMuted }]}>{staff?.email}</Text>
          <View style={[styles.rolePill, { backgroundColor: colors.warningBg, borderColor: colors.accentGold }]}>
            <Text style={[styles.roleTxt, { color: colors.accentGold }]}>
              {staff?.role?.replace("_", " ").toUpperCase()}
            </Text>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.secTitle, { color: colors.textSecondary }]}>Appearance</Text>
          <View style={styles.themeRow}>
            {(["system", "light", "dark"] as ThemePreference[]).map((opt) => (
              <Pressable
                key={opt}
                onPress={() => setPreference(opt)}
                style={[
                  styles.themeBtn,
                  {
                    borderColor: preference === opt ? colors.accentGold : colors.border,
                    backgroundColor: preference === opt ? colors.warningBg : colors.background,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.themeBtnTxt,
                    { color: preference === opt ? colors.accentGold : colors.textMuted },
                  ]}
                >
                  {opt.toUpperCase()}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchTitle, { color: colors.textPrimary }]}>
                Biometric Lock &amp; Quick Sign-In
              </Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                Lock on app resume and unlock cold starts with device biometrics
              </Text>
            </View>
            <Switch
              value={biometricEnabled}
              disabled={!biometricAvailable}
              onValueChange={(v) => void toggleBiometrics(v)}
              trackColor={{ false: colors.border, true: colors.accentGold }}
              thumbColor={biometricEnabled ? "#FAF7F1" : colors.isDark ? "#E4D2B5" : "#FFFFFF"}
            />
          </View>
          {biometricNote && (
            <Text style={[styles.noteText, { color: colors.warning }]}>{biometricNote}</Text>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.secTitle, { color: colors.textSecondary }]}>Push Notifications</Text>
          <View style={styles.kvRow}>
            <Text style={[styles.kvKey, { color: colors.textMuted }]}>Permission</Text>
            <Text
              style={[
                styles.kvVal,
                {
                  color:
                    pushStatus.permission === "granted"
                      ? colors.success
                      : pushStatus.permission === "denied" || pushStatus.permission === "error"
                        ? colors.danger
                        : colors.textPrimary,
                },
              ]}
            >
              {pushStatus.permission.toUpperCase()}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={[styles.kvKey, { color: colors.textMuted }]}>Device Token</Text>
            <Text style={[styles.kvVal, { color: colors.textPrimary }]} numberOfLines={1}>
              {pushStatus.maskedToken}
            </Text>
          </View>
          <View style={styles.kvRow}>
            <Text style={[styles.kvKey, { color: colors.textMuted }]}>Last Synced</Text>
            <Text style={[styles.kvVal, { color: colors.textPrimary }]}>
              {formatSyncTime(pushStatus.lastSyncedAt)}
            </Text>
          </View>
          {pushStatus.lastError && (
            <Text style={[styles.noteText, { color: colors.danger }]}>{pushStatus.lastError}</Text>
          )}
          <Pressable
            onPress={() => void refreshPushToken()}
            disabled={pushStatus.syncing}
            style={[
              styles.secondaryBtn,
              { borderColor: colors.accentGold, backgroundColor: colors.surfaceElevated },
            ]}
          >
            {pushStatus.syncing ? (
              <ActivityIndicator size="small" color={colors.accentGold} />
            ) : (
              <Text style={[styles.secondaryBtnTxt, { color: colors.accentGold }]}>
                Refresh Push Token
              </Text>
            )}
          </Pressable>
        </View>

        {biometricEnabled && (
          <Pressable
            onPress={() => void handleLockApp()}
            disabled={authActionBusy}
            style={[
              styles.lockBtn,
              {
                backgroundColor: colors.warningBg,
                borderColor: colors.accentGold,
                opacity: authActionBusy ? 0.65 : 1,
              },
            ]}
          >
            {locking ? (
              <ActivityIndicator size="small" color={colors.accentGold} />
            ) : (
              <Text style={[styles.lockBtnTxt, { color: colors.accentGold }]}>
                Lock App (Keep Biometrics Ready)
              </Text>
            )}
          </Pressable>
        )}

        <Pressable
          onPress={() => void handleSignOut()}
          disabled={authActionBusy}
          style={[
            styles.signOutBtn,
            {
              backgroundColor: colors.dangerBg,
              borderColor: colors.danger,
              opacity: authActionBusy ? 0.65 : 1,
            },
          ]}
        >
          {signingOut ? (
            <ActivityIndicator size="small" color={colors.danger} />
          ) : (
            <Text style={[styles.signOutTxt, { color: colors.danger }]}>Sign Out This Device</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 16, paddingVertical: 14, borderBottomWidth: 1 },
  title: { fontSize: 18, fontWeight: "800" },
  scroll: { padding: 16, gap: 12 },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  name: { fontSize: 18, fontWeight: "700" },
  meta: { fontSize: 13 },
  rolePill: {
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 4,
  },
  roleTxt: { fontSize: 10, fontWeight: "800" },
  secTitle: { fontSize: 12, fontWeight: "800", textTransform: "uppercase" },
  themeRow: { flexDirection: "row", gap: 8 },
  themeBtn: { flex: 1, borderWidth: 1, borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  themeBtnTxt: { fontSize: 11, fontWeight: "800" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  switchTitle: { fontSize: 14, fontWeight: "700" },
  kvRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  kvKey: { fontSize: 12 },
  kvVal: { fontSize: 12, fontWeight: "700", flexShrink: 1 },
  noteText: { fontSize: 12, fontWeight: "600" },
  secondaryBtn: {
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
    marginTop: 4,
  },
  secondaryBtnTxt: { fontSize: 12, fontWeight: "800" },
  lockBtn: { borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  lockBtnTxt: { fontSize: 14, fontWeight: "800" },
  signOutBtn: { borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  signOutTxt: { fontSize: 14, fontWeight: "800" },
});
