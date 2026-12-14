import { useTheme, type Theme } from "../settings/ThemeProvider";
import { useState } from "react";

import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import { type AuthenticatedNavigation } from "../navigation/AuthenticatedHeader";
import {
  addWatchedItem,
  useLocalWatchedItems,
  removeWatchedItem,
  updateWatchedItemAlert,
} from "./watchedItemsStore";
import { addProductToCart } from "../products/ProductCard";

export function LocalWatchedItems({
  navigation,
}: {
  navigation?: AuthenticatedNavigation;
}) {
  const styles = createStyles(useTheme().theme);
  const items = useLocalWatchedItems();
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [name, setName] = useState("");
  const [store, setStore] = useState("");
  const [currentPrice, setCurrentPrice] = useState("");
  const [targetPrice, setTargetPrice] = useState("");

  function formatPrice(value: string) {
    return value.startsWith("$") ? value : `$${value}`;
  }

  function addItem() {
    if (
      !name.trim() ||
      !store.trim() ||
      !/^\$?\d+(?:\.\d{1,2})?$/.test(currentPrice.trim()) ||
      !/^\$?\d+(?:\.\d{1,2})?$/.test(targetPrice.trim())
    ) {
      return;
    }

    const item = {
      id: `${name.trim()}-${Date.now()}`,
      name: name.trim(),
      store: store.trim(),
      currentPrice: formatPrice(currentPrice.trim()),
      targetPrice: formatPrice(targetPrice.trim()),
      alertEnabled: true,
    };
    addWatchedItem(item);
    setName("");
    setStore("");
    setCurrentPrice("");
    setTargetPrice("");
    setIsAddingItem(false);
  }

  function removeItem(id: string) {
    removeWatchedItem(id);
  }

  function setAlertEnabled(id: string, alertEnabled: boolean) {
    updateWatchedItemAlert(id, alertEnabled);
  }

  return (
    <View>
      <View style={styles.headingRow}>
        <View style={styles.headingContent}>
          <Text accessibilityRole="header" style={styles.title}>
            Saved on this device
          </Text>
          <Text style={styles.subtitle}>
            Track the prices you care about. Changes stay on this device for
            now.
          </Text>
        </View>
        <Pressable
          accessibilityLabel="Add manual item"
          accessibilityRole="button"
          onPress={() => setIsAddingItem(true)}
          style={styles.addButton}
        >
          <Text style={styles.addButtonText}>Add manually</Text>
        </Pressable>
      </View>

      {isAddingItem && (
        <View style={styles.formCard}>
          <Text accessibilityRole="header" style={styles.formTitle}>
            Watch an item
          </Text>
          <TextInput
            accessibilityLabel="Product name"
            onChangeText={setName}
            placeholder="Product name"
            placeholderTextColor="#888"
            style={styles.input}
            value={name}
          />
          <TextInput
            accessibilityLabel="Store"
            onChangeText={setStore}
            placeholder="Store"
            placeholderTextColor="#888"
            style={styles.input}
            value={store}
          />
          <TextInput
            accessibilityLabel="Current price"
            inputMode="decimal"
            keyboardType="decimal-pad"
            onChangeText={setCurrentPrice}
            placeholder="Current price"
            placeholderTextColor="#888"
            style={styles.input}
            value={currentPrice}
          />
          <TextInput
            accessibilityLabel="Target price"
            inputMode="decimal"
            keyboardType="decimal-pad"
            onChangeText={setTargetPrice}
            placeholder="Target price"
            placeholderTextColor="#888"
            style={styles.input}
            value={targetPrice}
          />
          <View style={styles.formActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setIsAddingItem(false)}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={addItem}
              style={styles.watchButton}
            >
              <Text style={styles.watchButtonText}>Watch item</Text>
            </Pressable>
          </View>
        </View>
      )}

      {items.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No device items yet</Text>
          <Text style={styles.emptyText}>
            Add a manual item or track a screenshot.
          </Text>
        </View>
      ) : (
        <View style={styles.items}>
          {items.map((item) => (
            <View key={item.id} style={styles.itemCard}>
              <View style={styles.itemHeader}>
                <Pressable
                  accessibilityLabel={`View details for ${item.name}`}
                  accessibilityRole="button"
                  onPress={() =>
                    navigation?.push?.(
                      `/watched-items/${encodeURIComponent(item.id)}`,
                    )
                  }
                  style={styles.itemContent}
                >
                  <Text style={styles.productName}>{item.name}</Text>
                  <Text style={styles.store}>{item.store}</Text>
                </Pressable>
                <Switch
                  accessibilityLabel={`${item.name} price alert`}
                  onValueChange={(enabled) => setAlertEnabled(item.id, enabled)}
                  thumbColor={item.alertEnabled ? "#FFFFFF" : "#B8B8B8"}
                  trackColor={{ false: "#4A4A4A", true: "#2E8B57" }}
                  value={item.alertEnabled}
                />
              </View>
              <View style={styles.priceRow}>
                <Text style={styles.currentPrice}>
                  Current price: {item.currentPrice}
                </Text>
                <Text style={styles.targetPrice}>
                  Target price: {item.targetPrice}
                </Text>
              </View>
              <Pressable
                accessibilityLabel={`Unwatch ${item.name}`}
                accessibilityRole="button"
                onPress={() => removeItem(item.id)}
                style={styles.unwatchButton}
              >
                <Text style={styles.unwatchButtonText}>Unwatch</Text>
              </Pressable>
              <Pressable
                accessibilityLabel={`Add ${item.name} to cart`}
                accessibilityRole="button"
                onPress={() =>
                  addProductToCart({ ...item, price: item.currentPrice })
                }
                style={styles.cartButton}
              >
                <Text style={styles.cartButtonText}>Add to cart</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    headingRow: { flexDirection: "row", gap: 12, marginBottom: 28 },
    headingContent: { flex: 1 },
    title: {
      color: theme.text,
      fontSize: 30,
      fontWeight: "700",
      marginBottom: 8,
    },
    subtitle: { color: theme.mutedText, fontSize: 16, lineHeight: 22 },
    addButton: {
      alignSelf: "flex-start",
      backgroundColor: "#2E8B57",
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    addButtonText: { color: "#fff", fontSize: 14, fontWeight: "700" },
    formCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      marginBottom: 20,
      padding: 16,
    },
    formTitle: {
      color: theme.text,
      fontSize: 18,
      fontWeight: "600",
      marginBottom: 14,
    },
    input: {
      borderColor: theme.border,
      borderRadius: 8,
      borderWidth: 1,
      color: theme.text,
      fontSize: 16,
      marginBottom: 12,
      paddingHorizontal: 12,
      paddingVertical: 11,
    },
    formActions: { flexDirection: "row", gap: 12, justifyContent: "flex-end" },
    cancelButton: { paddingHorizontal: 14, paddingVertical: 12 },
    cancelButtonText: {
      color: theme.mutedText,
      fontSize: 15,
      fontWeight: "600",
    },
    watchButton: {
      backgroundColor: "#2E8B57",
      borderRadius: 8,
      paddingHorizontal: 14,
      paddingVertical: 12,
    },
    watchButtonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
    items: { gap: 12 },
    itemCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: 16,
    },
    itemHeader: { alignItems: "center", flexDirection: "row" },
    itemContent: { flex: 1, paddingRight: 12 },
    productName: {
      color: theme.text,
      fontSize: 17,
      fontWeight: "600",
      marginBottom: 4,
    },
    store: { color: theme.mutedText, fontSize: 14 },
    priceRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 12,
      marginTop: 14,
    },
    currentPrice: { color: theme.text, fontSize: 15 },
    targetPrice: { color: "#79DCA0", fontSize: 15, fontWeight: "600" },
    unwatchButton: { alignSelf: "flex-start", marginTop: 16 },
    unwatchButtonText: { color: "#ff7777", fontSize: 14, fontWeight: "600" },
    cartButton: { alignSelf: "flex-start", marginTop: 12 },
    cartButtonText: { color: "#79DCA0", fontSize: 14, fontWeight: "600" },
    emptyCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: 22,
    },
    emptyTitle: {
      color: theme.text,
      fontSize: 17,
      fontWeight: "600",
      marginBottom: 6,
    },
    emptyText: { color: theme.mutedText, fontSize: 15, lineHeight: 21 },
  });
