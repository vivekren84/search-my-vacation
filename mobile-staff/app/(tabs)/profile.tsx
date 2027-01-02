import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSmvTheme, type ThemePreference } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";
import {
  apiChangeMyPassword,
  apiFetchMyProfile,
  apiUpdateMyProfile,
} from "@/src/lib/api";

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

  // Profile editor state
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [fullName, setFullName] = useState(staff?.fullName || "");
  const [profTitle, setProfTitle] = useState("");
  const [timezoneHours, setTimezoneHours] = useState("");
  const [standbyContact, setStandbyContact] = useState("");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  // Password rotation state
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  useEffect(() => {
    if (!editProfileOpen) return;
    let active = true;
    apiFetchMyProfile()
      .then((res) => {
        if (!active || !res.profile) return;
        setFullName(res.profile.fullName || "");
        setProfTitle(res.profile.professionalTitle || "");
        setTimezoneHours(res.profile.timezoneWorkingHours || "");
        setStandbyContact(res.profile.emergencyStandbyContact || "");
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [editProfileOpen]);

  const handleSaveProfile = async () => {
    if (!staff?.email || !fullName.trim() || savingProfile) return;
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileErr(null);
    try {
      const res = await apiUpdateMyProfile({
        email: staff.email,
        userId: staff.userId ?? undefined,
        fullName: fullName.trim(),
        professionalTitle: profTitle.trim(),
        timezoneWorkingHours: timezoneHours.trim(),
        emergencyStandbyContact: standbyContact.trim(),
      });
      setProfileMsg(res.message || "Advisor profile updated.");
    } catch (err: unknown) {
      setProfileErr(err instanceof Error ? err.message : "Failed to update profile.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (savingPw) return;
    if (!currentPassword || !newPassword || !confirmPassword) {
      setPwErr("Fill in all password fields.");
      return;
    }
    setSavingPw(true);
    setPwMsg(null);
    setPwErr(null);
    try {
      const res = await apiChangeMyPassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwMsg(res.message || "Password updated.");
    } catch (err: unknown) {
      setPwErr(err instanceof Error ? err.message : "Failed to update password.");
    } finally {
      setSavingPw(false);
    }
  };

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
          <View style={styles.secRow}>
            <Text style={[styles.secTitle, { color: colors.textSecondary }]}>Advisor Details</Text>
            <Pressable onPress={() => setEditProfileOpen((v) => !v)}>
              <Text style={[styles.linkTxt, { color: colors.accentGold }]}>
                {editProfileOpen ? "Close" : "Edit"}
              </Text>
            </Pressable>
          </View>
          {editProfileOpen ? (
            <View style={styles.formCol}>
              {profileErr && <Text style={[styles.noteText, { color: colors.danger }]}>{profileErr}</Text>}
              {profileMsg && <Text style={[styles.noteText, { color: colors.success }]}>{profileMsg}</Text>}
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Full Name"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
              />
              <TextInput
                value={profTitle}
                onChangeText={setProfTitle}
                placeholder="Professional Title"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
              />
              <TextInput
                value={timezoneHours}
                onChangeText={setTimezoneHours}
                placeholder="Working Hours (e.g. Asia/Kolkata 09:30-18:30)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
              />
              <TextInput
                value={standbyContact}
                onChangeText={setStandbyContact}
                placeholder="Emergency Standby Contact (optional)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
              />
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                Email, registered mobile, and role are governance-locked.
              </Text>
              <Pressable
                onPress={() => void handleSaveProfile()}
                disabled={savingProfile}
                style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
              >
                <Text style={[styles.primaryBtnTxt, { color: colors.accentText }]}>
                  {savingProfile ? "Saving..." : "Save Profile"}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              Update display name, advisor title, and standby hours.
            </Text>
          )}
        </View>

        <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={styles.secRow}>
            <Text style={[styles.secTitle, { color: colors.textSecondary }]}>Change Password</Text>
            <Pressable onPress={() => setPwOpen((v) => !v)}>
              <Text style={[styles.linkTxt, { color: colors.accentGold }]}>
                {pwOpen ? "Close" : "Update"}
              </Text>
            </Pressable>
          </View>
          {pwOpen ? (
            <View style={styles.formCol}>
              {pwErr && <Text style={[styles.noteText, { color: colors.danger }]}>{pwErr}</Text>}
              {pwMsg && <Text style={[styles.noteText, { color: colors.success }]}>{pwMsg}</Text>}
              <TextInput
                value={currentPassword}
                onChangeText={setCurrentPassword}
                secureTextEntry
                placeholder="Current Password"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
              />
              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                secureTextEntry
                placeholder="New Password (8+ chars, upper, lower, digit, symbol)"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
              />
              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry
                placeholder="Confirm New Password"
                placeholderTextColor={colors.textMuted}
                style={[styles.input, { color: colors.textPrimary, borderColor: colors.border, backgroundColor: colors.surfaceElevated }]}
              />
              <Pressable
                onPress={() => void handleChangePassword()}
                disabled={savingPw}
                style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
              >
                <Text style={[styles.primaryBtnTxt, { color: colors.accentText }]}>
                  {savingPw ? "Updating..." : "Update Password"}
                </Text>
              </Pressable>
            </View>
          ) : (
            <Text style={[styles.meta, { color: colors.textMuted }]}>
              Rotate your portal password in place.
            </Text>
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
  secRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  linkTxt: { fontSize: 12, fontWeight: "800" },
  formCol: { gap: 8, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  primaryBtn: { borderRadius: 10, paddingVertical: 11, alignItems: "center", marginTop: 2 },
  primaryBtnTxt: { fontSize: 12, fontWeight: "800" },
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
