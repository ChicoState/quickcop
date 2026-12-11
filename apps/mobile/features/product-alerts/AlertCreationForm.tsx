import { useEffect, useRef, useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

export type AlertChannel = "push" | "email" | "sms";
export type AlertStore = { id: string; name: string };
export type AlertRequest =
  | {
      type: "price";
      productId: string;
      thresholdPercent: number;
      channels: AlertChannel[];
    }
  | {
      type: "restock";
      productId: string;
      storeIds?: string[];
      channels: AlertChannel[];
      confirmInStock: boolean;
    };
export type AlertSubmitResult =
  | "created"
  | "confirmation_required"
  | "push_permission_denied"
  | "push_preference_disabled"
  | "error";

type Props = {
  productId: string;
  productName: string;
  stores: AlertStore[];
  onSubmit: (request: AlertRequest) => Promise<AlertSubmitResult>;
  onCreated: () => void;
};

export function AlertCreationForm({
  productId,
  productName,
  stores,
  onSubmit,
  onCreated,
}: Props) {
  const [type, setType] = useState<"price" | "restock">("price");
  const [threshold, setThreshold] = useState("10");
  const [channels, setChannels] = useState<AlertChannel[]>(["push"]);
  const [anyStore, setAnyStore] = useState(true);
  const [storeIds, setStoreIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit(confirmInStock = false) {
    if (!mounted.current) return;
    const percent = Number(threshold);
    if (!channels.length) {
      setError("Choose at least one delivery channel.");
      return;
    }
    if (
      type === "price" &&
      (!/^\d+$/.test(threshold) ||
        !Number.isInteger(percent) ||
        percent < 1 ||
        percent > 100)
    ) {
      setError("Enter a whole-number drop from 1 to 100%.");
      return;
    }
    if (type === "restock" && !anyStore && !storeIds.length) {
      setError("Choose at least one store.");
      return;
    }
    const request: AlertRequest =
      type === "price"
        ? { type, productId, thresholdPercent: percent, channels }
        : {
            type,
            productId,
            ...(anyStore ? {} : { storeIds }),
            channels,
            confirmInStock,
          };
    setError("");
    setBusy(true);
    try {
      const result = await onSubmit(request);
      if (!mounted.current) return;
      if (result === "created") onCreated();
      else if (
        result === "confirmation_required" &&
        type === "restock" &&
        !confirmInStock
      ) {
        Alert.alert(
          "Already in stock",
          "The product is in stock already. Do you want to create this alert for if the product goes out and back into stock?",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Create alert", onPress: () => void submit(true) },
          ],
        );
      } else if (result === "push_permission_denied")
        setError(
          "Allow notifications for QuickCop in Android settings to receive this alert.",
        );
      else if (result === "push_preference_disabled")
        setError(
          "Enable push notifications for this alert type in your account settings first.",
        );
      else setError("Could not create the alert. Try again.");
    } catch {
      if (mounted.current) setError("Could not create the alert. Try again.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>
        Create alert
      </Text>
      <Text style={styles.subtitle}>{productName}</Text>
      <Text style={styles.label}>Alert type</Text>
      <View style={styles.row}>
        {(["price", "restock"] as const).map((option) => (
          <Pressable
            key={option}
            accessibilityRole="radio"
            accessibilityLabel={
              option === "price" ? "Price drop" : "Back in stock"
            }
            accessibilityState={{ checked: type === option }}
            onPress={() => setType(option)}
            style={[styles.choice, type === option && styles.selected]}
          >
            <Text style={styles.text}>
              {option === "price" ? "Price drop" : "Back in stock"}
            </Text>
          </Pressable>
        ))}
      </View>
      {type === "price" ? (
        <View>
          <Text style={styles.label}>Minimum price drop (%)</Text>
          <TextInput
            accessibilityLabel="Minimum price drop percentage"
            keyboardType="number-pad"
            value={threshold}
            onChangeText={setThreshold}
            style={styles.input}
          />
          <Text style={styles.hint}>
            Compared with the lowest eligible store price when the alert starts.
          </Text>
        </View>
      ) : (
        <View>
          <View style={styles.switchRow}>
            <Text style={styles.label}>Any eligible store</Text>
            <Switch
              accessibilityLabel="Any eligible store"
              value={anyStore}
              onValueChange={setAnyStore}
            />
          </View>
          {!anyStore &&
            (stores.length ? (
              stores.map((store) => (
                <View key={store.id} style={styles.switchRow}>
                  <Text style={styles.text}>{store.name}</Text>
                  <Switch
                    accessibilityLabel={store.name}
                    value={storeIds.includes(store.id)}
                    onValueChange={(enabled) =>
                      setStoreIds((current) =>
                        enabled
                          ? [...current, store.id]
                          : current.filter((id) => id !== store.id),
                      )
                    }
                  />
                </View>
              ))
            ) : (
              <Text style={styles.hint}>No eligible stores available.</Text>
            ))}
        </View>
      )}
      <Text style={styles.label}>Notify me by</Text>
      <View style={styles.switchRow}>
        <Text style={styles.text}>Push notification</Text>
        <Switch
          accessibilityLabel="Push notification"
          value={channels.includes("push")}
          onValueChange={(enabled) => setChannels(enabled ? ["push"] : [])}
        />
      </View>
      {error ? (
        <Text accessibilityLiveRegion="polite" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => void submit()}
        style={styles.button}
      >
        <Text style={styles.buttonText}>
          {busy ? "Creating…" : "Create alert"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    backgroundColor: "#000",
    padding: 20,
    paddingBottom: 40,
    flexGrow: 1,
  },
  title: { color: "#fff", fontSize: 28, fontWeight: "700" },
  subtitle: { color: "#aaa", fontSize: 16, marginTop: 6, marginBottom: 24 },
  label: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
    marginTop: 18,
    marginBottom: 10,
  },
  text: { color: "#fff", fontSize: 15 },
  hint: { color: "#aaa", fontSize: 14, lineHeight: 20, marginTop: 8 },
  row: { flexDirection: "row", gap: 10 },
  choice: { borderColor: "#555", borderWidth: 1, borderRadius: 8, padding: 12 },
  selected: { borderColor: "#79DCA0", backgroundColor: "#1d3a28" },
  input: {
    borderColor: "#555",
    borderWidth: 1,
    borderRadius: 8,
    color: "#fff",
    padding: 12,
  },
  switchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
  },
  error: { color: "#FFB4AB", marginTop: 16 },
  button: {
    backgroundColor: "#2E8B57",
    borderRadius: 8,
    padding: 16,
    alignItems: "center",
    marginTop: 24,
  },
  buttonText: { color: "#fff", fontWeight: "700", fontSize: 16 },
});
