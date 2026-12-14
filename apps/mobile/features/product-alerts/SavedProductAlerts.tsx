import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  deleteProductAlert,
  loadProductAlertsPage,
  setProductAlertEnabled,
  resetProductAlertBaseline,
  updatePriceAlert,
  updateRestockAlert,
  loadEligibleAlertStores,
  type SavedProductAlert,
} from "../api/productAlertClient";

export function SavedProductAlerts() {
  const [alerts, setAlerts] = useState<SavedProductAlert[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [threshold, setThreshold] = useState("");
  const [channels, setChannels] = useState<string[]>([]);
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [selectedStores, setSelectedStores] = useState<string[]>([]);
  const [anyStore, setAnyStore] = useState(true);
  const [loadingStores, setLoadingStores] = useState(false);
  const request = useRef(0);
  const editRequest = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    setLoading(true);
    setError("");
    const result = await loadProductAlertsPage();
    if (request.current !== current) return;
    setAlerts(result?.items ?? null);
    setNextCursor(result?.nextCursor ?? null);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
    return () => {
      request.current++;
      editRequest.current++;
    };
  }, [load]);
  async function loadMore() {
    if (!nextCursor || loadingMore) return;
    const current = request.current;
    setLoadingMore(true);
    setError("");
    const result = await loadProductAlertsPage(nextCursor);
    if (current !== request.current) return;
    setLoadingMore(false);
    if (!result) {
      setError("Unable to load more alerts. Try again.");
      return;
    }
    setAlerts((items) => [
      ...(items ?? []),
      ...result.items.filter(
        (item) => !items?.some((existing) => existing.id === item.id),
      ),
    ]);
    setNextCursor(result.nextCursor);
  }

  async function remove(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    const current = request.current;
    const success = await deleteProductAlert(id);
    if (current !== request.current) return;
    setBusy(false);
    if (success) {
      setAlerts(
        (previous) => previous?.filter((item) => item.id !== id) ?? null,
      );
      setConfirm(null);
    } else setError("Unable to delete alert. Try again.");
  }
  async function toggle(alert: SavedProductAlert) {
    if (busy) return;
    setBusy(true);
    setError("");
    const current = request.current;
    const enabled = !alert.enabled;
    const success = await setProductAlertEnabled(alert.id, enabled);
    if (current !== request.current) return;
    setBusy(false);
    if (success)
      setAlerts(
        (previous) =>
          previous?.map((item) =>
            item.id === alert.id ? { ...item, enabled } : item,
          ) ?? null,
      );
    else setError("Unable to update alert. Try again.");
  }
  async function reset(alert: SavedProductAlert) {
    if (busy) return;
    setBusy(true);
    setError("");
    const current = request.current;
    const result = await resetProductAlertBaseline(alert.id);
    if (current !== request.current) return;
    setBusy(false);
    if (result) {
      setAlerts(
        (previous) =>
          previous?.map((item) =>
            item.id === alert.id
              ? { ...item, baselineMinor: result.baselineMinor }
              : item,
          ) ?? null,
      );
      setConfirmReset(null);
    } else setError("Unable to reset baseline. Try again.");
  }
  async function beginEdit(alert: SavedProductAlert) {
    const edit = ++editRequest.current;
    setLoadingStores(false);
    setEditId(alert.id);
    setThreshold(String(alert.thresholdPercent ?? ""));
    setChannels(alert.channels);
    setError("");
    if (alert.type === "restock") {
      setAnyStore(alert.anyStore !== false);
      setSelectedStores(alert.storeIds ?? []);
      setStores([]);
      setLoadingStores(true);
      const current = request.current;
      const result = await loadEligibleAlertStores(alert.productId);
      if (current !== request.current || edit !== editRequest.current) return;
      setLoadingStores(false);
      if (result) setStores(result);
      else {
        setEditId(null);
        setError("Unable to load eligible stores. Try again.");
      }
    }
  }
  async function saveEdit(alert: SavedProductAlert) {
    if (busy) return;
    const value = Number(threshold);
    if (
      channels.length === 0 ||
      (alert.type === "price_drop" &&
        (!/^\d+$/.test(threshold) || value < 1 || value > 100)) ||
      (alert.type === "restock" && !anyStore && selectedStores.length === 0)
    ) {
      setError(
        "Choose at least one channel and a whole-number drop from 1 to 100%.",
      );
      return;
    }
    setBusy(true);
    setError("");
    const current = request.current;
    const success =
      alert.type === "price_drop"
        ? await updatePriceAlert(alert.id, value, channels)
        : await updateRestockAlert(
            alert.id,
            anyStore ? null : selectedStores,
            channels,
          );
    if (current !== request.current) return;
    setBusy(false);
    if (success) {
      setAlerts(
        (previous) =>
          previous?.map((item) =>
            item.id === alert.id
              ? {
                  ...item,
                  thresholdPercent: alert.type === "price_drop" ? value : null,
                  channels,
                  ...(alert.type === "restock"
                    ? { anyStore, storeIds: anyStore ? [] : selectedStores }
                    : {}),
                }
              : item,
          ) ?? null,
      );
      setEditId(null);
    } else setError("Unable to update alert. Try again.");
  }
  if (loading)
    return <ActivityIndicator accessibilityLabel="Loading saved alerts" />;
  if (!alerts)
    return (
      <View style={styles.content}>
        <Text style={styles.text}>Unable to load saved alerts.</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry loading alerts"
          onPress={() => void load()}
        >
          <Text style={styles.action}>Retry</Text>
        </Pressable>
      </View>
    );
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>
        Saved alerts
      </Text>
      <Text style={styles.subtitle}>
        Delivery is not available yet. Your alerts are saved for local testing.
      </Text>
      {alerts.length === 0 ? (
        <Text style={styles.text}>No saved alerts yet.</Text>
      ) : (
        alerts.map((alert) => (
          <View key={alert.id} style={styles.card}>
            <Text style={styles.name}>{alert.name}</Text>
            <Text style={styles.text}>
              {alert.type === "price_drop"
                ? `Price drop: ${alert.thresholdPercent}%`
                : "Restock"}{" "}
              · {alert.enabled ? "Active" : "Paused"}
            </Text>
            {alert.type === "price_drop" && (
              <Text style={styles.text}>
                {alert.baselineMinor === null
                  ? "Waiting for a baseline"
                  : `Baseline: $${(alert.baselineMinor / 100).toFixed(2)}`}
              </Text>
            )}
            <Text style={styles.text}>
              Channels: {alert.channels.join(", ")}
            </Text>
            <Pressable
              disabled={busy}
              accessibilityRole="button"
              accessibilityLabel={`${alert.enabled ? "Pause" : "Resume"} ${alert.name} alert`}
              onPress={() => void toggle(alert)}
            >
              <Text style={styles.action}>
                {alert.enabled ? "Pause" : "Resume"}
              </Text>
            </Pressable>
            {editId === alert.id ? (
              <View>
                {alert.type === "price_drop" && (
                  <>
                    <Text style={styles.text}>Price drop percentage</Text>
                    <TextInput
                      accessibilityLabel="Price drop percentage"
                      keyboardType="number-pad"
                      value={threshold}
                      onChangeText={setThreshold}
                      style={styles.input}
                    />
                  </>
                )}
                {alert.type === "restock" &&
                  (loadingStores ? (
                    <ActivityIndicator accessibilityLabel="Loading stores" />
                  ) : (
                    <View>
                      <Text style={styles.text}>
                        Stores already in stock will be watched for a future
                        restock.
                      </Text>
                      {[true, false].map((all) => (
                        <Pressable
                          key={String(all)}
                          accessibilityRole="radio"
                          accessibilityLabel={
                            all ? "All eligible stores" : "Selected stores"
                          }
                          accessibilityState={{ checked: anyStore === all }}
                          onPress={() => setAnyStore(all)}
                        >
                          <Text style={styles.action}>
                            {all ? "All eligible stores" : "Selected stores"}
                          </Text>
                        </Pressable>
                      ))}
                      {!anyStore &&
                        stores.map((store) => (
                          <Pressable
                            key={store.id}
                            accessibilityRole="checkbox"
                            accessibilityLabel={store.name}
                            accessibilityState={{
                              checked: selectedStores.includes(store.id),
                            }}
                            onPress={() =>
                              setSelectedStores((current) =>
                                current.includes(store.id)
                                  ? current.filter((id) => id !== store.id)
                                  : [...current, store.id],
                              )
                            }
                          >
                            <Text style={styles.action}>
                              {selectedStores.includes(store.id) ? "✓ " : "○ "}
                              {store.name}
                            </Text>
                          </Pressable>
                        ))}
                    </View>
                  ))}
                {(["push", "email", "sms"] as const)
                  .filter(
                    (channel) =>
                      channel === "push" || alert.channels.includes(channel),
                  )
                  .map((channel) => (
                    <Pressable
                      key={channel}
                      accessibilityRole="checkbox"
                      accessibilityLabel={channel}
                      accessibilityState={{
                        checked: channels.includes(channel),
                      }}
                      onPress={() =>
                        setChannels((current) =>
                          current.includes(channel)
                            ? current.filter((item) => item !== channel)
                            : [...current, channel],
                        )
                      }
                    >
                      <Text style={styles.action}>
                        {channels.includes(channel) ? "✓ " : "○ "}
                        {channel}
                      </Text>
                    </Pressable>
                  ))}
                <Pressable
                  disabled={busy || loadingStores}
                  accessibilityRole="button"
                  accessibilityLabel={`Save ${alert.name} alert`}
                  onPress={() => void saveEdit(alert)}
                >
                  <Text style={styles.action}>Save</Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Cancel editing ${alert.name} alert`}
                  onPress={() => {
                    setEditId(null);
                    setError("");
                  }}
                >
                  <Text style={styles.action}>Cancel</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${alert.name} alert`}
                onPress={() => void beginEdit(alert)}
              >
                <Text style={styles.action}>Edit</Text>
              </Pressable>
            )}
            {alert.type === "price_drop" &&
              (confirmReset === alert.id ? (
                <View>
                  <Text style={styles.text}>
                    Use the current eligible price as a new baseline?
                  </Text>
                  <Pressable
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={`Confirm reset ${alert.name} baseline`}
                    onPress={() => void reset(alert)}
                  >
                    <Text style={styles.action}>Confirm reset</Text>
                  </Pressable>
                  <Pressable
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={`Cancel reset ${alert.name} baseline`}
                    onPress={() => setConfirmReset(null)}
                  >
                    <Text style={styles.action}>Cancel</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Reset ${alert.name} baseline`}
                  onPress={() => setConfirmReset(alert.id)}
                >
                  <Text style={styles.action}>Reset baseline</Text>
                </Pressable>
              ))}
            {confirm === alert.id ? (
              <View>
                <Text style={styles.text}>Delete this alert?</Text>
                <Pressable
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Confirm delete ${alert.name} alert`}
                  onPress={() => void remove(alert.id)}
                >
                  <Text style={styles.action}>Confirm delete</Text>
                </Pressable>
                <Pressable
                  disabled={busy}
                  accessibilityRole="button"
                  onPress={() => setConfirm(null)}
                >
                  <Text style={styles.action}>Cancel</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Delete ${alert.name} alert`}
                onPress={() => setConfirm(alert.id)}
              >
                <Text style={styles.action}>Delete</Text>
              </Pressable>
            )}
          </View>
        ))
      )}
      {nextCursor ? (
        <Pressable
          disabled={loadingMore}
          accessibilityRole="button"
          accessibilityLabel="Load more alerts"
          onPress={() => void loadMore()}
        >
          <Text style={styles.action}>
            {loadingMore ? "Loading..." : "Load more alerts"}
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
  subtitle: { color: "#aaa", marginBottom: 20, lineHeight: 21 },
  card: {
    backgroundColor: "#161616",
    borderColor: "#2b2b2b",
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
  },
  name: { color: "#fff", fontSize: 17, fontWeight: "600", marginBottom: 8 },
  text: { color: "#ddd", lineHeight: 22 },
  action: { color: "#79DCA0", paddingVertical: 10 },
  error: { color: "#FFB4AB" },
  input: {
    color: "#fff",
    borderWidth: 1,
    borderColor: "#777",
    borderRadius: 6,
    padding: 8,
  },
});
