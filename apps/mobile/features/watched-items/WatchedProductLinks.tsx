import { useTheme, type Theme } from "../settings/ThemeProvider";
import { useRef, useState } from "react";

import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";

import {
  requestProductPreview,
  type ProductPreview,
} from "../api/productPreviewClient";
import type { NewWatchedItem } from "../api/watchedItemsClient";
import type { AuthenticatedNavigation } from "../navigation/AuthenticatedHeader";
import { addProductToCart, ProductCard } from "../products/ProductCard";
import { useWatchedItems } from "./WatchedItemsContext";

export function WatchedProductLinks({
  previewProduct = requestProductPreview,
  navigation,
}: {
  navigation?: AuthenticatedNavigation;
  previewProduct?: (url: string) => Promise<ProductPreview>;
}) {
  const styles = createStyles(useTheme().theme);
  const sharedItems = useWatchedItems();
  const [isSaving, setIsSaving] = useState(false);
  const writeInProgress = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isAddingItem, setIsAddingItem] = useState(false);
  const [productUrl, setProductUrl] = useState("");
  const [targetPrice, setTargetPrice] = useState("");
  const [preview, setPreview] = useState<ProductPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);

  if (!sharedItems) return null;
  const { items, isLoading, loadError, retry, save, remove, setAlert } =
    sharedItems;
  const actionsDisabled = isLoading || Boolean(loadError) || isSaving;

  async function previewItem() {
    const url = productUrl.trim();
    if (!url) return;

    setIsPreviewing(true);
    setPreviewError(null);
    setPreview(null);
    try {
      setPreview(await previewProduct(url));
    } catch (error) {
      setPreviewError(
        error instanceof Error
          ? error.message
          : "We could not preview this product.",
      );
    } finally {
      setIsPreviewing(false);
    }
  }

  async function writeItem(write: () => Promise<void>) {
    if (writeInProgress.current) return;
    writeInProgress.current = true;
    setIsSaving(true);
    setSaveError(null);
    try {
      await write();
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : "Could not update watched items.",
      );
    } finally {
      writeInProgress.current = false;
      setIsSaving(false);
    }
  }

  function addItem() {
    if (!preview || !targetPrice.trim()) return;

    const price = targetPrice.trim();
    if (!/^\$?\d+(?:\.\d{1,2})?$/.test(price)) {
      setSaveError("Enter a valid target price.");
      return;
    }

    const item: NewWatchedItem = {
      name: preview.name,
      store: storeName(preview.sourceUrl),
      currentPrice: formatCurrency(preview.priceCents, preview.currency),
      targetPrice: formatPrice(price),
      imageUrl: preview.images[0],
      sourceUrl: preview.sourceUrl,
    };

    void writeItem(async () => {
      await save(item);
      closeForm();
    });
  }

  function closeForm() {
    setIsAddingItem(false);
    setProductUrl("");
    setTargetPrice("");
    setPreview(null);
    setPreviewError(null);
    setSaveError(null);
  }

  return (
    <View style={styles.section} testID="watched-product-links">
      <View style={styles.headingRow}>
        <Text accessibilityRole="header" style={styles.title}>
          Product Links
        </Text>
        <Pressable
          accessibilityLabel="Add item"
          accessibilityRole="button"
          disabled={isSaving}
          onPress={() => setIsAddingItem(true)}
          style={styles.addButton}
        >
          <Text style={styles.addButtonText}>Add Item</Text>
        </Pressable>
      </View>

      {isAddingItem && (
        <View style={styles.formCard}>
          <Text accessibilityRole="header" style={styles.formTitle}>
            Watch an item
          </Text>
          <TextInput
            editable={!isSaving && !isPreviewing}
            accessibilityLabel="Product URL"
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={(value) => {
              setProductUrl(value);
              setPreview(null);
              setPreviewError(null);
            }}
            placeholder="Product URL (https://...)"
            placeholderTextColor="#888"
            style={styles.input}
            value={productUrl}
          />
          <Pressable
            accessibilityRole="button"
            disabled={isPreviewing || isSaving || !productUrl.trim()}
            onPress={previewItem}
            style={styles.previewButton}
          >
            <Text style={styles.previewButtonText}>
              {isPreviewing ? "Previewing…" : "Preview product"}
            </Text>
          </Pressable>
          {previewError && <Text style={styles.errorText}>{previewError}</Text>}
          {preview && (
            <View style={styles.previewCard}>
              <Text style={styles.previewName}>{preview.name}</Text>
              <Text style={styles.previewPrice}>
                Current price:{" "}
                {formatCurrency(preview.priceCents, preview.currency)}
              </Text>
            </View>
          )}
          <TextInput
            editable={!isSaving}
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
              disabled={isSaving || isPreviewing}
              onPress={closeForm}
              style={styles.cancelButton}
            >
              <Text style={styles.cancelButtonText}>Cancel</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={actionsDisabled || !preview || !targetPrice.trim()}
              onPress={addItem}
              style={styles.watchButton}
            >
              <Text style={styles.watchButtonText}>Watch item</Text>
            </Pressable>
          </View>
        </View>
      )}

      {saveError && (
        <Text accessibilityLiveRegion="polite" style={styles.errorText}>
          {saveError}
        </Text>
      )}
      {isLoading ? (
        <Text accessibilityLiveRegion="polite" style={styles.emptyText}>
          Loading product links…
        </Text>
      ) : loadError ? (
        <View style={styles.emptyCard}>
          <Text accessibilityLiveRegion="polite" style={styles.errorText}>
            {loadError}
          </Text>
          <Pressable accessibilityRole="button" onPress={retry}>
            <Text style={styles.addButtonText}>Retry</Text>
          </Pressable>
        </View>
      ) : items.length > 0 ? (
        <View style={styles.items}>
          {items.map((item) => (
            <View key={item.id}>
              <ProductCard
                imageUrl={item.imageUrl}
                name={item.name}
                onAddToCart={() =>
                  addProductToCart({
                    ...item,
                    price: item.currentPrice,
                    productUrl: item.sourceUrl,
                  })
                }
                price={item.currentPrice}
                store={item.store}
                targetPrice={item.targetPrice}
              />
              <View style={styles.itemActions}>
                {navigation && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`View details for ${item.name}`}
                    onPress={() =>
                      (navigation.push ?? navigation.replace)(
                        `/watched-items/${encodeURIComponent(item.id)}`,
                      )
                    }
                  >
                    <Text style={styles.addButtonText}>Details</Text>
                  </Pressable>
                )}
                <View style={styles.alertControl}>
                  <Text style={styles.alertLabel}>Price alert</Text>
                  <Switch
                    disabled={actionsDisabled}
                    accessibilityLabel={`${item.name} price alert`}
                    onValueChange={(enabled) =>
                      void writeItem(() => setAlert(item.id, enabled))
                    }
                    thumbColor={item.alertEnabled ? "#FFFFFF" : "#B8B8B8"}
                    trackColor={{ false: "#4A4A4A", true: "#2E8B57" }}
                    value={item.alertEnabled}
                  />
                </View>
                <Pressable
                  accessibilityLabel={`Unwatch ${item.name}`}
                  accessibilityRole="button"
                  disabled={actionsDisabled}
                  onPress={() => void writeItem(() => remove(item.id))}
                >
                  <Text style={styles.unwatchButtonText}>Unwatch</Text>
                </Pressable>
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function formatPrice(value: string) {
  return value.startsWith("$") ? value : `$${value}`;
}

function formatCurrency(priceCents: number, currency: string) {
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
    }).format(priceCents / 100);
  } catch {
    return `${currency} ${(priceCents / 100).toFixed(2)}`;
  }
}

function storeName(sourceUrl: string) {
  try {
    const hostname = new URL(sourceUrl).hostname.replace(/^www\./, "");
    const name = hostname.split(".")[0] ?? "Store";
    return name.charAt(0).toUpperCase() + name.slice(1);
  } catch {
    return "Store";
  }
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    section: { marginBottom: 24 },
    headingRow: {
      alignItems: "center",
      flexDirection: "row",
      gap: 12,
      justifyContent: "space-between",
      marginBottom: 12,
    },
    title: { color: theme.text, fontSize: 21, fontWeight: "600" },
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
    previewButton: {
      alignSelf: "flex-start",
      backgroundColor: theme.border,
      borderRadius: 8,
      marginBottom: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    previewButtonText: { color: "#fff", fontSize: 14, fontWeight: "600" },
    errorText: { color: "#ff9999", fontSize: 14, marginBottom: 12 },
    previewCard: {
      backgroundColor: theme.surface,
      borderRadius: 8,
      marginBottom: 12,
      padding: 12,
    },
    previewName: { color: theme.text, fontSize: 16, fontWeight: "600" },
    previewPrice: { color: theme.mutedText, fontSize: 14, marginTop: 4 },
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
    itemActions: {
      alignItems: "center",
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      paddingHorizontal: 12,
    },
    alertControl: { alignItems: "center", flexDirection: "row", gap: 8 },
    alertLabel: { color: theme.mutedText, fontSize: 14 },
    unwatchButtonText: { color: "#ff7777", fontSize: 14, fontWeight: "600" },
    emptyCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: 22,
    },
    emptyText: { color: theme.mutedText, fontSize: 15, lineHeight: 21 },
  });
