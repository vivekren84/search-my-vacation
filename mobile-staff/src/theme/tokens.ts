import React, { createContext, useContext, useEffect, useMemo, useState } from "react";
import { useColorScheme } from "react-native";
import * as SecureStore from "expo-secure-store";
import * as SystemUI from "expo-system-ui";

export type ThemePreference = "system" | "light" | "dark";

export interface SmvThemeColors {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accentGold: string;
  accentSaffron: string;
  accentText: string;
  success: string;
  successBg: string;
  warning: string;
  warningBg: string;
  danger: string;
  dangerBg: string;
}

const LIGHT_COLORS: SmvThemeColors = {
  isDark: false,
  background: "#FAF7F1",
  surface: "#FFFFFF",
  surfaceElevated: "#F4EDE0",
  border: "#E4D2B5",
  textPrimary: "#2A211C",
  textSecondary: "#5B3712",
  textMuted: "#7C6855",
  accentGold: "#F5951C",
  accentSaffron: "#F36523",
  accentText: "#2A211C",
  success: "#047857",
  successBg: "rgba(16, 185, 129, 0.14)",
  warning: "#B45309",
  warningBg: "rgba(245, 149, 28, 0.16)",
  danger: "#BE123C",
  dangerBg: "rgba(225, 29, 72, 0.12)",
};

const DARK_COLORS: SmvThemeColors = {
  isDark: true,
  background: "#09090B",
  surface: "#121215",
  surfaceElevated: "#1F1713",
  border: "#362B25",
  textPrimary: "#FAF7F1",
  textSecondary: "#E4D2B5",
  textMuted: "#A8A29E",
  accentGold: "#F5951C",
  accentSaffron: "#F36523",
  accentText: "#09090B",
  success: "#34D399",
  successBg: "rgba(16, 185, 129, 0.16)",
  warning: "#FBBF24",
  warningBg: "rgba(245, 149, 28, 0.18)",
  danger: "#FB7185",
  dangerBg: "rgba(225, 29, 72, 0.16)",
};

const THEME_PREF_KEY = "smv_staff_theme_pref";

interface ThemeContextValue {
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  colors: SmvThemeColors;
}

const ThemeContext = createContext<ThemeContextValue>({
  preference: "system",
  setPreference: () => {},
  colors: DARK_COLORS,
});

export function SmvThemeProvider({ children }: { children: React.ReactNode }) {
  const osScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>("system");

  useEffect(() => {
    SecureStore.getItemAsync(THEME_PREF_KEY)
      .then((val) => {
        if (val === "light" || val === "dark" || val === "system") {
          setPreferenceState(val);
        }
      })
      .catch(() => {});
  }, []);

  const setPreference = (pref: ThemePreference) => {
    setPreferenceState(pref);
    SecureStore.setItemAsync(THEME_PREF_KEY, pref).catch(() => {});
  };

  const resolvedDark =
    preference === "dark" ? true : preference === "light" ? false : osScheme !== "light";

  const colors = resolvedDark ? DARK_COLORS : LIGHT_COLORS;

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  const value = useMemo(
    () => ({ preference, setPreference, colors }),
    [preference, colors]
  );

  return React.createElement(ThemeContext.Provider, { value }, children);
}

export function useSmvTheme() {
  return useContext(ThemeContext);
}
