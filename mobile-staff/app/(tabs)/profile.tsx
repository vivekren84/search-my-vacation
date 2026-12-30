import React from "react";
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSmvTheme, type ThemePreference } from "@/src/theme/tokens";
import { useAuth } from "@/src/context/AuthContext";

export default function ProfileScreen() {
  const { colors, preference, setPreference } = useSmvTheme();
  const { staff, biometricEnabled, toggleBiometrics, signOut } = useAuth();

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
              <Text style={[styles.switchTitle, { color: colors.textPrimary }]}>Biometric Unlock</Text>
              <Text style={[styles.meta, { color: colors.textMuted }]}>
                Require fingerprint or face unlock on app resume
              </Text>
            </View>
            <Switch
              value={biometricEnabled}
              onValueChange={(v) => void toggleBiometrics(v)}
              trackColor={{ false: colors.border, true: colors.accentGold }}
              thumbColor={colors.surface}
            />
          </View>
        </View>

        <Pressable
          onPress={() => void signOut()}
          style={[styles.signOutBtn, { backgroundColor: colors.dangerBg, borderColor: colors.danger }]}
        >
          <Text style={[styles.signOutTxt, { color: colors.danger }]}>Sign Out This Device</Text>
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
  signOutBtn: { borderWidth: 1, borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  signOutTxt: { fontSize: 14, fontWeight: "800" },
});
