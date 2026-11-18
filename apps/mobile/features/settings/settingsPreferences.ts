import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type ThemePreference = "dark" | "light";

export type SettingsPreferences = {
  theme: ThemePreference;
  priceDropAlerts: boolean;
  restockAlerts: boolean;
  autoFillCheckout: boolean;
  maximumPurchasePrice: string;
};

const STORAGE_KEY = "quickcop.settings-preferences";

export const defaultSettingsPreferences: SettingsPreferences = {
  theme: "dark",
  priceDropAlerts: false,
  restockAlerts: false,
  autoFillCheckout: false,
  maximumPurchasePrice: "",
};

function readWebPreferences(): Partial<SettingsPreferences> | null {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return null;
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as Partial<SettingsPreferences>) : null;
  } catch {
    return null;
  }
}

function mergePreferences(
  value: Partial<SettingsPreferences> | null | undefined,
): SettingsPreferences {
  return {
    ...defaultSettingsPreferences,
    ...value,
    theme: value?.theme === "light" ? "light" : "dark",
    priceDropAlerts: value?.priceDropAlerts === true,
    restockAlerts: value?.restockAlerts === true,
    autoFillCheckout: value?.autoFillCheckout === true,
    maximumPurchasePrice:
      typeof value?.maximumPurchasePrice === "string"
        ? value.maximumPurchasePrice
        : "",
  };
}

let preferences = mergePreferences(readWebPreferences());

export function getSettingsPreferences() {
  return preferences;
}

export function setSettingsPreferences(next: SettingsPreferences) {
  preferences = mergePreferences(next);
  const serialized = JSON.stringify(preferences);
  if (Platform.OS === "web") {
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Keep the in-memory preference if local storage is unavailable.
    }
  } else {
    void SecureStore.setItemAsync(STORAGE_KEY, serialized).catch(() => {
      // Keep the in-memory preference if secure storage is unavailable.
    });
  }
}

export async function loadSettingsPreferences() {
  if (Platform.OS !== "web") {
    try {
      const stored = await SecureStore.getItemAsync(STORAGE_KEY);
      if (stored) preferences = mergePreferences(JSON.parse(stored));
    } catch {
      // Keep the in-memory defaults if secure storage is unavailable.
    }
  }
  return preferences;
}

export function validateMaximumPurchasePrice(value: string) {
  const normalized = value.trim();
  if (!normalized) return "Enter a default maximum purchase price.";
  const amount = Number(normalized);
  if (!Number.isFinite(amount) || amount < 0) {
    return "Enter a valid maximum purchase price.";
  }
  return null;
}

export function resetSettingsPreferencesForTests() {
  preferences = { ...defaultSettingsPreferences };
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    localStorage.removeItem(STORAGE_KEY);
  }
}
