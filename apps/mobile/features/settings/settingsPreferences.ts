import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type ThemePreference = "dark" | "light";

export type SettingsPreferences = {
  theme: ThemePreference;
  autoFillCheckout: boolean;
  maximumPurchasePrice: string;
};

const STORAGE_KEY = "quickcop.settings-preferences";

export const defaultSettingsPreferences: SettingsPreferences = {
  theme: "dark",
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
    theme: value?.theme === "light" ? "light" : "dark",
    autoFillCheckout: value?.autoFillCheckout === true,
    maximumPurchasePrice:
      typeof value?.maximumPurchasePrice === "string"
        ? value.maximumPurchasePrice
        : "",
  };
}

let preferences = mergePreferences(readWebPreferences());
let revision = 0;
let loading: Promise<SettingsPreferences> | undefined;

export function getSettingsPreferences() {
  return preferences;
}

export function setSettingsPreferences(next: SettingsPreferences) {
  preferences = mergePreferences(next);
  revision += 1;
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

export function loadSettingsPreferences() {
  loading ??= readNativePreferences();
  return loading.then(() => preferences);
}

async function readNativePreferences() {
  const startingRevision = revision;
  if (Platform.OS !== "web") {
    try {
      const stored = await SecureStore.getItemAsync(STORAGE_KEY);
      if (stored && startingRevision === revision)
        preferences = mergePreferences(JSON.parse(stored));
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
  loading = undefined;
  revision += 1;
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    localStorage.removeItem(STORAGE_KEY);
  }
}
