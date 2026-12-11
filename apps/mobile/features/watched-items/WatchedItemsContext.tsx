import {
  createContext,
  useContext,
  useEffect,
  useEffectEvent,
  useState,
  type ReactNode,
} from "react";

import {
  listWatchedItems,
  removeWatchedItem,
  saveWatchedItem,
  updateWatchedItemAlert,
  type NewWatchedItem,
  type WatchedItem,
} from "../api/watchedItemsClient";

type WatchedItemsContextValue = {
  items: WatchedItem[];
  isLoading: boolean;
  loadError: string | null;
  retry: () => void;
  save: (item: NewWatchedItem) => Promise<void>;
  remove: (id: string) => Promise<void>;
  setAlert: (id: string, enabled: boolean) => Promise<void>;
};

const WatchedItemsContext = createContext<WatchedItemsContextValue | null>(
  null,
);

export function WatchedItemsProvider({
  children,
  initialItems = [],
  accessToken,
}: {
  children: ReactNode;
  initialItems?: WatchedItem[];
  accessToken?: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [isLoading, setIsLoading] = useState(Boolean(accessToken));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const signedIn = Boolean(accessToken);

  // The parent keys this provider by user ID. A token refresh keeps the list
  // mounted while new requests use that account's latest token.
  const load = useEffectEvent(async (signal: AbortSignal) => {
    if (!accessToken) return;
    try {
      const savedItems = await listWatchedItems(accessToken, signal);
      if (!signal.aborted) setItems(savedItems);
    } catch (error) {
      if (!signal.aborted) {
        setLoadError(
          error instanceof Error
            ? error.message
            : "Could not load watched items.",
        );
      }
    } finally {
      if (!signal.aborted) setIsLoading(false);
    }
  });

  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [signedIn, retryCount]);

  function retry() {
    setLoadError(null);
    setIsLoading(true);
    setRetryCount((count) => count + 1);
  }

  async function save(item: NewWatchedItem) {
    if (!accessToken) throw new Error("Sign in to watch products.");
    const saved = await saveWatchedItem(accessToken, item);
    setItems((current) =>
      current.some(({ id }) => id === saved.id)
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [...current, saved],
    );
  }

  async function remove(id: string) {
    if (!accessToken) throw new Error("Sign in to unwatch products.");
    await removeWatchedItem(accessToken, id);
    setItems((current) => current.filter((item) => item.id !== id));
  }

  async function setAlert(id: string, enabled: boolean) {
    if (!accessToken) throw new Error("Sign in to update price alerts.");
    const saved = await updateWatchedItemAlert(accessToken, id, enabled);
    setItems((current) =>
      current.map((item) => (item.id === id ? saved : item)),
    );
  }

  return (
    <WatchedItemsContext.Provider
      value={{ items, isLoading, loadError, retry, save, remove, setAlert }}
    >
      {children}
    </WatchedItemsContext.Provider>
  );
}

export function useWatchedItems() {
  return useContext(WatchedItemsContext);
}
