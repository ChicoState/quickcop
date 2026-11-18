import { createContext, useContext, useEffect, useMemo, useState } from "react";

import {
  defaultSettingsPreferences,
  getSettingsPreferences,
  loadSettingsPreferences,
  setSettingsPreferences,
  type ThemePreference,
} from "./settingsPreferences";

type Theme = {
  background: string;
  surface: string;
  border: string;
  text: string;
  mutedText: string;
  icon: string;
};

export const themes: Record<ThemePreference, Theme> = {
  dark: {
    background: "#000000",
    surface: "#161616",
    border: "#333333",
    text: "#FFFFFF",
    mutedText: "#BDBDBD",
    icon: "#FFFFFF",
  },
  light: {
    background: "#F5F7F6",
    surface: "#FFFFFF",
    border: "#D7DEDA",
    text: "#142018",
    mutedText: "#526158",
    icon: "#000000",
  },
};

type ThemeContextValue = {
  preference: ThemePreference;
  theme: Theme;
  setPreference: (value: ThemePreference) => void;
};

const ThemeContext = createContext<ThemeContextValue>({
  preference: defaultSettingsPreferences.theme,
  theme: themes.dark,
  setPreference: () => undefined,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(
    getSettingsPreferences().theme,
  );

  useEffect(() => {
    void loadSettingsPreferences().then((settings) =>
      setPreferenceState(settings.theme),
    );
  }, []);

  function setPreference(value: ThemePreference) {
    setPreferenceState(value);
    setSettingsPreferences({ ...getSettingsPreferences(), theme: value });
  }

  const value = useMemo(
    () => ({ preference, theme: themes[preference], setPreference }),
    [preference],
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
