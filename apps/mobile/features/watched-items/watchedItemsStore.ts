import { useEffect, useSyncExternalStore } from "react";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

export type WatchedItem = {
  id: string;
  name: string;
  store: string;
  currentPrice: string;
  targetPrice: string;
  alertEnabled: boolean;
  availability?: "in_stock" | "out_of_stock" | "limited" | "unknown";
  productUrl?: string;
  screenshotUri?: string;
  screenshotUris?: string[];
};

const STORAGE_KEY = "quickcop.watched-items";
let watchedItems = readWebItems() ?? [];
const listeners = new Set<() => void>();
let loading: Promise<WatchedItem[]> | undefined;
let revision = 0;

function readWebItems(): WatchedItem[] | null {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return null;

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? (JSON.parse(stored) as WatchedItem[]) : null;
  } catch {
    return null;
  }
}

function persistWatchedItems() {
  revision += 1;
  listeners.forEach((notify) => notify());
  const serialized = JSON.stringify(watchedItems);

  if (Platform.OS === "web") {
    try {
      localStorage.setItem(STORAGE_KEY, serialized);
    } catch {
      // Local storage may be unavailable in private browsing or tests.
    }
    return;
  }

  void SecureStore.setItemAsync(STORAGE_KEY, serialized).catch(() => {
    // Secure storage may be unavailable on an unsupported device.
  });
}

export function loadWatchedItems() {
  loading ??= readNativeItems();
  return loading;
}

async function readNativeItems() {
  if (Platform.OS !== "web") {
    const startingRevision = revision;
    try {
      const stored = await SecureStore.getItemAsync(STORAGE_KEY);
      if (stored && revision === startingRevision) {
        const items = JSON.parse(stored);
        if (Array.isArray(items)) {
          watchedItems = items;
          listeners.forEach((notify) => notify());
        }
      }
    } catch {
      // Keep the in-memory list when secure storage cannot be read.
    }
  }
  return watchedItems;
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

export function useLocalWatchedItems() {
  const items = useSyncExternalStore(
    subscribe,
    getWatchedItems,
    getWatchedItems,
  );
  useEffect(() => {
    void loadWatchedItems();
  }, []);
  return items;
}

export function getWatchedItems() {
  return watchedItems;
}

export function addWatchedItem(item: WatchedItem) {
  watchedItems = [...watchedItems, item];
  persistWatchedItems();
}

export function removeWatchedItem(id: string) {
  watchedItems = watchedItems.filter((item) => item.id !== id);
  persistWatchedItems();
}

export type WatchedItemUpdates = Pick<
  WatchedItem,
  "name" | "store" | "productUrl" | "targetPrice"
>;

export function updateWatchedItem(id: string, updates: WatchedItemUpdates) {
  watchedItems = watchedItems.map((item) =>
    item.id === id ? { ...item, ...updates } : item,
  );
  persistWatchedItems();
}

export function updateWatchedItemAlert(id: string, alertEnabled: boolean) {
  watchedItems = watchedItems.map((item) =>
    item.id === id ? { ...item, alertEnabled } : item,
  );
  persistWatchedItems();
}

export function resetWatchedItemsForTests() {
  watchedItems = [];
  loading = undefined;
  revision += 1;
  if (Platform.OS === "web" && typeof localStorage !== "undefined") {
    localStorage.removeItem(STORAGE_KEY);
  }
}
