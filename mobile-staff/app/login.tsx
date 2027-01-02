import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSmvTheme } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";

export default function LoginScreen() {
  const { colors, preference, setPreference } = useSmvTheme();
  const {
    signInWithPassword,
    sendOtp,
    verifyOtp,
    signInWithGoogle,
    signInWithBiometrics,
    hasBiometricSignIn,
    biometricEnabled,
    biometricNote,
    revokedBanner,
    clearRevokedBanner,
  } = useAuth();

  const [mode, setMode] = useState<"password" | "otp">("password");
  const [channel, setChannel] = useState<"sms" | "email">("sms");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSentTo, setOtpSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cycleTheme = () => {
    const next = preference === "system" ? "light" : preference === "light" ? "dark" : "system";
    setPreference(next);
  };

  const handleBiometricSignIn = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithBiometrics();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Biometric sign-in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setError(null);
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Google Sign-In failed.");
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordSubmit = async () => {
    if (!identifier.trim() || !password) {
      setError("Please enter your email or mobile and password.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await signInWithPassword(identifier.trim(), password);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Sign in failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSendOtp = async () => {
    if (!identifier.trim()) {
      setError("Please enter your email or registered mobile number.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await sendOtp(identifier.trim(), channel);
      setOtpSentTo(res.destination || identifier.trim());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to send verification code.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (!identifier.trim() || otpCode.trim().length < 6) {
      setError("Enter the 6-digit verification code.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      await verifyOtp(identifier.trim(), otpCode.trim());
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Invalid verification code.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            <View>
              <Text style={[styles.brandTitle, { color: colors.accentGold }]}>
                SEARCH MY VACATION
              </Text>
              <Text style={[styles.brandSub, { color: colors.textMuted }]}>
                SMV Staff · Advisory Workspace
              </Text>
              {(process.env.EXPO_PUBLIC_ENV ?? "development") !== "production" && (
                <View
                  style={[
                    styles.themeChip,
                    {
                      alignSelf: "flex-start",
                      marginTop: 6,
                      backgroundColor: colors.warningBg,
                      borderColor: colors.accentGold,
                    },
                  ]}
                >
                  <Text style={[styles.themeChipText, { color: colors.accentGold }]}>
                    ENV: {(process.env.EXPO_PUBLIC_ENV ?? "development").toUpperCase()}
                  </Text>
                </View>
              )}
            </View>
            <Pressable
              onPress={cycleTheme}
              style={[
                styles.themeChip,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.themeChipText, { color: colors.textSecondary }]}>
                Theme: {preference}
              </Text>
            </Pressable>
          </View>

          {revokedBanner && (
            <Pressable
              onPress={clearRevokedBanner}
              style={[
                styles.alertBox,
                { backgroundColor: colors.dangerBg, borderColor: colors.danger },
              ]}
            >
              <Text style={[styles.alertText, { color: colors.danger }]}>{revokedBanner}</Text>
            </Pressable>
          )}

          {error && (
            <View
              style={[
                styles.alertBox,
                { backgroundColor: colors.dangerBg, borderColor: colors.danger },
              ]}
            >
              <Text style={[styles.alertText, { color: colors.danger }]}>{error}</Text>
            </View>
          )}

          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
              Staff Portal Sign In
            </Text>
            <Text style={[styles.cardDesc, { color: colors.textMuted }]}>
              Invite-only access for curated journeys &amp; advisory operations.
            </Text>

            {hasBiometricSignIn ? (
              <Pressable
                onPress={() => void handleBiometricSignIn()}
                disabled={busy}
                style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
              >
                <Text style={[styles.primaryBtnText, { color: colors.accentText }]}>
                  Sign in with Biometrics
                </Text>
              </Pressable>
            ) : biometricEnabled ? (
              <Text style={[styles.cardDesc, { color: colors.accentGold }]}>
                {biometricNote || "Sign in once with credentials to re-enable biometric sign-in."}
              </Text>
            ) : null}

            <Pressable
              onPress={() => void handleGoogle()}
              disabled={busy}
              style={[
                styles.googleBtn,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.accentGold },
              ]}
            >
              <Text style={[styles.googleBtnText, { color: colors.textPrimary }]}>
                Continue with Google
              </Text>
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
              <Text style={[styles.dividerLabel, { color: colors.textMuted }]}>OR CREDENTIALS</Text>
              <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
            </View>

            <View
              style={[
                styles.segmentWrap,
                { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
              ]}
            >
              <Pressable
                onPress={() => {
                  setMode("password");
                  setError(null);
                }}
                style={[
                  styles.segmentBtn,
                  mode === "password" && { backgroundColor: colors.accentGold },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: mode === "password" ? colors.accentText : colors.textMuted },
                  ]}
                >
                  Password
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setMode("otp");
                  setError(null);
                }}
                style={[
                  styles.segmentBtn,
                  mode === "otp" && { backgroundColor: colors.accentGold },
                ]}
              >
                <Text
                  style={[
                    styles.segmentText,
                    { color: mode === "otp" ? colors.accentText : colors.textMuted },
                  ]}
                >
                  Single-Channel OTP
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Email or Registered Mobile
            </Text>
            <TextInput
              value={identifier}
              onChangeText={setIdentifier}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="advisor@searchmyvacation.com"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: colors.background,
                  borderColor: colors.border,
                  color: colors.textPrimary,
                },
              ]}
            />

            {mode === "password" ? (
              <>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Password</Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder="Enter password"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.background,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                    },
                  ]}
                />
                <Pressable
                  onPress={() => void handlePasswordSubmit()}
                  disabled={busy}
                  style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
                >
                  {busy ? (
                    <ActivityIndicator color={colors.accentText} />
                  ) : (
                    <Text style={[styles.primaryBtnText, { color: colors.accentText }]}>
                      Sign In
                    </Text>
                  )}
                </Pressable>
              </>
            ) : (
              <>
                <View style={styles.channelRow}>
                  {(["sms", "email"] as const).map((ch) => (
                    <Pressable
                      key={ch}
                      onPress={() => setChannel(ch)}
                      style={[
                        styles.channelPill,
                        {
                          borderColor: channel === ch ? colors.accentGold : colors.border,
                          backgroundColor:
                            channel === ch ? colors.warningBg : colors.background,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.channelText,
                          { color: channel === ch ? colors.accentGold : colors.textMuted },
                        ]}
                      >
                        {ch === "sms" ? "SMS (Mobile)" : "Email"}
                      </Text>
                    </Pressable>
                  ))}
                </View>

                <Pressable
                  onPress={() => void handleSendOtp()}
                  disabled={busy}
                  style={[
                    styles.secondaryBtn,
                    { borderColor: colors.accentGold, backgroundColor: colors.surfaceElevated },
                  ]}
                >
                  <Text style={[styles.secondaryBtnText, { color: colors.accentGold }]}>
                    {otpSentTo ? "Resend Verification Code" : "Send Verification Code"}
                  </Text>
                </Pressable>

                {otpSentTo && (
                  <>
                    <Text style={[styles.otpNote, { color: colors.success }]}>
                      Code dispatched to {otpSentTo}
                    </Text>
                    <TextInput
                      value={otpCode}
                      onChangeText={setOtpCode}
                      keyboardType="number-pad"
                      maxLength={6}
                      placeholder="6-digit OTP"
                      placeholderTextColor={colors.textMuted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.background,
                          borderColor: colors.border,
                          color: colors.textPrimary,
                          letterSpacing: 6,
                          textAlign: "center",
                          fontWeight: "700",
                        },
                      ]}
                    />
                    <Pressable
                      onPress={() => void handleVerifyOtp()}
                      disabled={busy}
                      style={[styles.primaryBtn, { backgroundColor: colors.accentGold }]}
                    >
                      {busy ? (
                        <ActivityIndicator color={colors.accentText} />
                      ) : (
                        <Text style={[styles.primaryBtnText, { color: colors.accentText }]}>
                          Verify &amp; Sign In
                        </Text>
                      )}
                    </Pressable>
                  </>
                )}
              </>
            )}
          </View>

          <Text style={[styles.footer, { color: colors.textMuted }]}>
            {`© ${new Date().getFullYear()} Search My Vacation.`}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, padding: 20, justifyContent: "space-between", gap: 16 },
  topRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  brandTitle: { fontSize: 15, fontWeight: "800", letterSpacing: 1.4 },
  brandSub: { fontSize: 12, marginTop: 2 },
  themeChip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  themeChipText: { fontSize: 11, fontWeight: "600" },
  alertBox: { borderWidth: 1, borderRadius: 12, padding: 12 },
  alertText: { fontSize: 12, fontWeight: "600" },
  card: { borderWidth: 1, borderRadius: 20, padding: 20, gap: 10 },
  cardTitle: { fontSize: 18, fontWeight: "700" },
  cardDesc: { fontSize: 12, lineHeight: 18 },
  googleBtn: {
    marginTop: 6,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: "center",
  },
  googleBtnText: { fontSize: 14, fontWeight: "700" },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 6 },
  dividerLine: { flex: 1, height: 1 },
  dividerLabel: { fontSize: 10, fontWeight: "700", letterSpacing: 1.2 },
  segmentWrap: { flexDirection: "row", borderWidth: 1, borderRadius: 12, padding: 3 },
  segmentBtn: { flex: 1, paddingVertical: 9, borderRadius: 9, alignItems: "center" },
  segmentText: { fontSize: 12, fontWeight: "700" },
  label: { fontSize: 11, fontWeight: "600", marginTop: 4 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 14 },
  channelRow: { flexDirection: "row", gap: 8, marginTop: 4 },
  channelPill: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: "center",
  },
  channelText: { fontSize: 12, fontWeight: "700" },
  secondaryBtn: {
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    marginTop: 4,
  },
  secondaryBtnText: { fontSize: 13, fontWeight: "700" },
  otpNote: { fontSize: 12, fontWeight: "600", textAlign: "center" },
  primaryBtn: { borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 6 },
  primaryBtnText: { fontSize: 14, fontWeight: "800" },
  footer: { textAlign: "center", fontSize: 11, paddingVertical: 8 },
});
