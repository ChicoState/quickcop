import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  loadAlertStoreExclusionsPage,
  setAlertStoreExcluded,
  type AlertStoreExclusion,
} from "../api/productAlertClient";

export function StoreExclusions() {
  const [stores, setStores] = useState<AlertStoreExclusion[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true);
    setError("");
    const result = await loadAlertStoreExclusionsPage();
    if (current !== generation.current) return;
    setStores(result?.items ?? null);
    setNextCursor(result?.nextCursor ?? null);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
    return () => {
      generation.current++;
    };
  }, [load]);
  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    const current = generation.current;
    setLoadingMore(true);
    setError("");
    const result = await loadAlertStoreExclusionsPage(nextCursor);
    if (current !== generation.current) return;
    setLoadingMore(false);
    if (!result) {
      setError("Unable to load more stores. Try again.");
      return;
    }
    setStores((items) => [
      ...(items ?? []),
      ...result.items.filter(
        (item) => !items?.some((existing) => existing.id === item.id),
      ),
    ]);
    setNextCursor(result.nextCursor);
  }

  async function setExcluded(id: string, excluded: boolean) {
    if (busy) return;
    const current = generation.current;
    setBusy(true);
    setError("");
    const saved = await setAlertStoreExcluded(id, excluded);
    if (current !== generation.current) return;
    setBusy(false);
    if (!saved) {
      setError("Unable to update this store. Try again.");
      return;
    }
    setStores(
      (items) =>
        items?.map((item) => (item.id === id ? { ...item, excluded } : item)) ??
        null,
    );
  }
  if (loading) return <ActivityIndicator accessibilityLabel="Loading stores" />;
  if (!stores)
    return (
      <View style={styles.content}>
        <Text style={styles.text}>Unable to load stores.</Text>
        <Pressable accessibilityRole="button" onPress={() => void load()}>
          <Text style={styles.action}>Retry</Text>
        </Pressable>
      </View>
    );
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>
        Store exclusions
      </Text>
      <Text style={styles.description}>
        Excluded stores are ignored for your price and restock alerts. Changes
        may update your alerts immediately.
      </Text>
      {stores.length === 0 ? (
        <Text style={styles.text}>No stores are available yet.</Text>
      ) : (
        stores.map((store) => (
          <View key={store.id} style={styles.row}>
            <View style={styles.info}>
              <Text style={styles.name}>{store.name}</Text>
              <Text style={styles.description}>
                {store.excluded ? "Excluded" : "Included"}
              </Text>
            </View>
            <Switch
              accessibilityLabel={`Exclude ${store.name}`}
              disabled={busy}
              value={store.excluded}
              onValueChange={(value) => void setExcluded(store.id, value)}
            />
          </View>
        ))
      )}
      {nextCursor ? (
        <Pressable
          disabled={loadingMore}
          accessibilityRole="button"
          accessibilityLabel="Load more stores"
          onPress={() => void loadMore()}
        >
          <Text style={styles.action}>
            {loadingMore ? "Loading..." : "Load more stores"}
          </Text>
        </Pressable>
      ) : null}
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  content: { padding: 20, paddingBottom: 40 },
  title: { color: "#fff", fontSize: 28, fontWeight: "700", marginBottom: 8 },
  description: { color: "#aaa", lineHeight: 21, marginBottom: 18 },
  text: { color: "#fff" },
  action: { color: "#79DCA0", paddingVertical: 12 },
  row: {
    backgroundColor: "#161616",
    borderColor: "#2b2b2b",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    flexDirection: "row",
    alignItems: "center",
  },
  info: { flex: 1 },
  name: { color: "#fff", fontSize: 17, fontWeight: "600", marginBottom: 4 },
  error: { color: "#FFB4AB" },
});
