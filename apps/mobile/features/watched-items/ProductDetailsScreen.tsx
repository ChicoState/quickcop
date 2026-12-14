import { useTheme, type Theme } from "../settings/ThemeProvider";
import { useState } from "react";
import {
  Image,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  AuthenticatedHeader,
  type AuthenticatedNavigation,
} from "../navigation/AuthenticatedHeader";
import { addProductToCart } from "../products/ProductCard";
import { type WatchedItem, type WatchedItemUpdates } from "./watchedItemsStore";

type ProductDetailsScreenProps = {
  item: WatchedItem;
  actionError?: string;
  actionPending?: boolean;
  onSave?: (updates: WatchedItemUpdates) => void;
  onToggleAlert?: (enabled: boolean) => void;
  onUnwatch?: () => void;
  navigation?: AuthenticatedNavigation;
  onLogout?: () => void | Promise<void>;
};

export function ProductDetailsScreen({
  item,
  actionError,
  actionPending,
  onSave,
  onToggleAlert,
  onUnwatch,
  navigation,
  onLogout,
}: ProductDetailsScreenProps) {
  const styles = createStyles(useTheme().theme);
  const [name, setName] = useState(item.name);
  const [store, setStore] = useState(item.store);
  const [productUrl, setProductUrl] = useState(item.productUrl ?? "");
  const [targetPrice, setTargetPrice] = useState(
    item.targetPrice.replace(/^\$/, ""),
  );
  const [screenshotUnavailable, setScreenshotUnavailable] = useState(false);
  const [saved, setSaved] = useState(false);
  const [validationError, setValidationError] = useState("");
  const retailerUrl = parseRetailerUrl(productUrl);

  function saveChanges() {
    if (
      !name.trim() ||
      !store.trim() ||
      !/^\$?\d+(?:\.\d{1,2})?$/.test(targetPrice.trim()) ||
      (productUrl.trim() && !retailerUrl)
    ) {
      setSaved(false);
      setValidationError(
        "Enter a product name, retailer, valid target price and an optional HTTPS URL.",
      );
      return;
    }
    setValidationError("");
    onSave?.({
      name: name.trim(),
      store: store.trim(),
      productUrl: productUrl.trim() || undefined,
      targetPrice: targetPrice.trim().startsWith("$")
        ? targetPrice.trim()
        : `$${targetPrice.trim()}`,
    });
    setSaved(true);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <AuthenticatedHeader navigation={navigation} onLogout={onLogout} />
        <Text accessibilityRole="header" style={styles.title}>
          Product Details
        </Text>

        {item.screenshotUri && !screenshotUnavailable ? (
          <Image
            accessibilityLabel="Original product screenshot"
            onError={() => setScreenshotUnavailable(true)}
            source={{ uri: item.screenshotUri }}
            style={styles.screenshot}
          />
        ) : item.screenshotUri ? (
          <View style={styles.unavailableCard}>
            <Text style={styles.unavailableTitle}>Screenshot unavailable</Text>
            <Text style={styles.secondaryText}>
              The original image is no longer available on this device.
            </Text>
          </View>
        ) : (
          <View style={styles.unavailableCard}>
            <Text style={styles.unavailableTitle}>No screenshot saved</Text>
            <Text style={styles.secondaryText}>
              This item was not tracked from a screenshot.
            </Text>
          </View>
        )}

        <View style={styles.detailsCard}>
          <Text style={styles.label}>Product name</Text>
          <TextInput
            editable={Boolean(onSave)}
            accessibilityLabel="Product name"
            onChangeText={setName}
            style={styles.input}
            value={name}
          />
          <Text style={styles.label}>Retailer</Text>
          <TextInput
            editable={Boolean(onSave)}
            accessibilityLabel="Retailer"
            onChangeText={setStore}
            style={styles.input}
            value={store}
          />
          <Text style={styles.label}>Product URL</Text>
          <TextInput
            editable={Boolean(onSave)}
            accessibilityLabel="Product URL"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setProductUrl}
            style={styles.input}
            value={productUrl}
          />
          <Text style={styles.label}>Current price</Text>
          <Text style={styles.value}>{item.currentPrice || "Unavailable"}</Text>
          <Text style={styles.label}>Target price</Text>
          <TextInput
            editable={Boolean(onSave)}
            accessibilityLabel="Target price"
            keyboardType="decimal-pad"
            onChangeText={setTargetPrice}
            style={styles.input}
            value={targetPrice}
          />
        </View>

        {retailerUrl && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open retailer URL"
            onPress={() =>
              void Linking.openURL(retailerUrl.href).catch(() =>
                setValidationError("Could not open the retailer URL."),
              )
            }
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryButtonText}>Open retailer URL</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Add ${item.name} to cart`}
          onPress={() =>
            addProductToCart({ ...item, price: item.currentPrice })
          }
          style={styles.secondaryButton}
        >
          <Text style={styles.secondaryButtonText}>Add to cart</Text>
        </Pressable>
        {(validationError || actionError) && (
          <Text accessibilityRole="alert" style={styles.unwatchText}>
            {validationError || actionError}
          </Text>
        )}
        {onSave && (
          <Pressable
            accessibilityRole="button"
            onPress={saveChanges}
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>Save changes</Text>
          </Pressable>
        )}
        {saved && <Text style={styles.saved}>Saved locally.</Text>}
        <View style={styles.watchRow}>
          <Text style={styles.value}>Price alert</Text>
          <Switch
            accessibilityLabel={`${item.name} price alert`}
            disabled={actionPending}
            onValueChange={onToggleAlert}
            value={item.alertEnabled}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={actionPending}
          onPress={onUnwatch}
          style={styles.unwatchButton}
        >
          <Text style={styles.unwatchText}>Unwatch item</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

function parseRetailerUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password
      ? url
      : null;
  } catch {
    return null;
  }
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { backgroundColor: theme.background, flex: 1 },
    content: { padding: 20, paddingBottom: 48 },
    title: {
      color: theme.text,
      fontSize: 30,
      fontWeight: "700",
      marginBottom: 20,
    },
    screenshot: {
      backgroundColor: theme.surface,
      height: 260,
      marginBottom: 18,
      width: "100%",
    },
    unavailableCard: {
      backgroundColor: theme.surface,
      borderRadius: 12,
      marginBottom: 18,
      padding: 18,
    },
    unavailableTitle: {
      color: theme.text,
      fontSize: 17,
      fontWeight: "600",
      marginBottom: 6,
    },
    secondaryText: { color: theme.mutedText, fontSize: 14, lineHeight: 20 },
    detailsCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: 16,
    },
    label: { color: theme.mutedText, fontSize: 13, marginBottom: 6 },
    input: {
      borderColor: theme.border,
      borderRadius: 8,
      borderWidth: 1,
      color: theme.text,
      fontSize: 16,
      marginBottom: 14,
      padding: 11,
    },
    value: { color: theme.text, fontSize: 16, marginBottom: 14 },
    primaryButton: {
      alignItems: "center",
      backgroundColor: "#2E8B57",
      borderRadius: 8,
      marginTop: 16,
      padding: 14,
    },
    primaryButtonText: { color: "#fff", fontSize: 15, fontWeight: "700" },
    secondaryButton: {
      alignItems: "center",
      borderColor: "#2E8B57",
      borderRadius: 8,
      borderWidth: 1,
      marginTop: 16,
      padding: 13,
    },
    secondaryButtonText: { color: "#79DCA0", fontSize: 15, fontWeight: "700" },
    saved: { color: "#79DCA0", marginTop: 12, textAlign: "center" },
    watchRow: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "space-between",
      marginTop: 20,
    },
    unwatchButton: { marginTop: 18 },
    unwatchText: { color: "#ff7777", fontSize: 14, fontWeight: "600" },
  });
