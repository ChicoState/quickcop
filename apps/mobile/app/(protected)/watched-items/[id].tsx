import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Text } from "react-native";

import { useAuth } from "../../../features/auth/AuthProvider";
import { ProductDetailsScreen } from "../../../features/watched-items/ProductDetailsScreen";
import { useWatchedItems } from "../../../features/watched-items/WatchedItemsContext";
import {
  useLocalWatchedItems,
  removeWatchedItem,
  updateWatchedItem,
  updateWatchedItemAlert,
} from "../../../features/watched-items/watchedItemsStore";

export default function WatchedItemDetailsRoute() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { logout } = useAuth();
  const localItem = useLocalWatchedItems().find((item) => item.id === id);
  const shared = useWatchedItems();
  const link = shared?.items.find((item) => item.id === id);
  const item = localItem ?? (link && { ...link, productUrl: link.sourceUrl });
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const back = () => router.replace("/(protected)/watched-items");

  async function updateLink(operation: () => Promise<void>) {
    setPending(true);
    setError("");
    try {
      await operation();
    } catch {
      setError("Could not update this watched item. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (!item) {
    return (
      <Text>
        {shared?.isLoading
          ? "Loading watched item…"
          : "Watched item not found."}
      </Text>
    );
  }

  return (
    <ProductDetailsScreen
      key={item.id}
      item={item}
      actionError={error}
      actionPending={pending}
      onSave={
        localItem ? (updates) => updateWatchedItem(item.id, updates) : undefined
      }
      onToggleAlert={(enabled) => {
        if (localItem) updateWatchedItemAlert(item.id, enabled);
        else if (shared)
          void updateLink(() => shared.setAlert(item.id, enabled));
      }}
      onUnwatch={() => {
        if (localItem) {
          removeWatchedItem(item.id);
          back();
        } else if (shared) {
          void updateLink(async () => {
            await shared.remove(item.id);
            back();
          });
        }
      }}
      navigation={{
        push: (route) => router.push(`/(protected)${route}` as never),
        replace: (route) => router.replace(route as never),
      }}
      onLogout={async () => {
        await logout();
      }}
    />
  );
}
