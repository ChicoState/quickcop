import { useTheme, type Theme } from "../settings/ThemeProvider";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useRef, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  AuthenticatedHeader,
  type AuthenticatedNavigation,
} from "../navigation/AuthenticatedHeader";
import {
  recognizeScreenshots,
  type ScreenshotRecognition,
  type ScreenshotAvailability,
} from "../api/screenshotRecognitionClient";
import { addWatchedItem } from "../watched-items/watchedItemsStore";

export type ScreenshotProductForm = {
  productName: string;
  store: string;
  productUrl: string;
  displayedPrice: string;
  availability: ScreenshotAvailability;
  targetPrice: string;
};

export function validateScreenshotProduct(
  screenshotUri: string | string[] | null,
  form: ScreenshotProductForm,
) {
  if (
    !screenshotUri ||
    (Array.isArray(screenshotUri) && screenshotUri.length === 0)
  ) {
    return "Select a product screenshot first.";
  }
  if (!form.productName.trim()) return "Enter a product name.";
  if (!form.store.trim()) return "Enter a store or website.";

  const targetPrice = Number(form.targetPrice);
  if (
    !form.targetPrice.trim() ||
    !Number.isFinite(targetPrice) ||
    targetPrice <= 0
  ) {
    return "Enter a valid target price greater than zero.";
  }

  if (form.productUrl.trim()) {
    try {
      new URL(form.productUrl.trim());
    } catch {
      return "Enter a valid product URL or leave it blank.";
    }
  }

  return null;
}

type ScreenshotTrackingScreenProps = {
  navigation?: AuthenticatedNavigation;
  onLogout?: () => void | Promise<void>;
};

const demoProduct: ScreenshotProductForm = {
  productName: "",
  store: "",
  productUrl: "",
  displayedPrice: "",
  availability: "unknown",
  targetPrice: "89.99",
};

export function ScreenshotTrackingScreen({
  navigation,
  onLogout,
}: ScreenshotTrackingScreenProps) {
  const styles = createStyles(useTheme().theme);
  const [screenshotUris, setScreenshotUris] = useState<string[]>([]);
  const [form, setForm] = useState<ScreenshotProductForm>(demoProduct);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisElapsedSeconds, setAnalysisElapsedSeconds] = useState(0);
  const [pendingRecognition, setPendingRecognition] =
    useState<ScreenshotRecognition | null>(null);
  const editedFields = useRef(new Set<string>());

  useEffect(() => {
    if (!isAnalyzing) {
      setAnalysisElapsedSeconds(0);
      return;
    }
    const startedAt = Date.now();
    const timer = setInterval(
      () =>
        setAnalysisElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000)),
      1000,
    );
    return () => clearInterval(timer);
  }, [isAnalyzing]);

  function updateForm(field: keyof ScreenshotProductForm, value: string) {
    setSaved(false);
    editedFields.current.add(field);
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function selectScreenshots(
    mode: "add" | "replace",
    replaceIndex?: number,
  ) {
    setError(null);
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      setError("Photo library access is needed to choose a screenshot.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: false,
      // Preserve readable text while avoiding unnecessarily large JPEG uploads.
      quality: 0.9,
      allowsMultipleSelection: mode === "add",
      selectionLimit: mode === "add" ? 5 - screenshotUris.length : 1,
    });

    if (!result.canceled && result.assets.length) {
      const selectedUris = result.assets
        .map((asset) => asset.uri)
        .filter(Boolean);
      const nextUris =
        mode === "replace" && replaceIndex !== undefined
          ? screenshotUris.map((uri, index) =>
              index === replaceIndex ? selectedUris[0] : uri,
            )
          : [...screenshotUris, ...selectedUris].slice(0, 5);
      setScreenshotUris(nextUris);
      setSaved(false);
      setIsAnalyzing(true);
      const recognition = await recognizeScreenshots(nextUris);
      setIsAnalyzing(false);
      if (recognition.ok) {
        if (
          recognition.data.needsConfirmation ||
          recognition.data.differentProducts ||
          recognition.data.conflicts.length
        ) {
          setPendingRecognition(recognition.data);
          setError(
            `Some screenshots conflict${recognition.data.conflicts.length ? `: ${recognition.data.conflicts.join("; ")}` : ". Please confirm before using the combined result."}`,
          );
        } else {
          applyRecognition(recognition.data);
        }
        if (recognition.data.missingFields.length) {
          setError(
            (current) =>
              `${current ? `${current} ` : ""}Missing: ${formatMissingFields(recognition.data.missingFields)}. Upload another screenshot if it shows those fields.`,
          );
        }
      } else {
        setError(
          recognition.failure === "validation"
            ? "One or more screenshots is too large or unsupported. Choose images totaling no more than 45 MB."
            : recognition.failure === "rate_limited"
              ? "AI recognition is temporarily rate limited. You can enter the details manually."
              : recognition.failure === "timeout"
                ? "AI recognition took too long. Your screenshots are still selected, and you can enter the details manually."
                : "AI recognition was unavailable. You can enter the details manually.",
        );
      }
    }
  }

  function applyRecognition(recognition: ScreenshotRecognition) {
    setForm((current) => ({
      ...current,
      productName: editedFields.current.has("productName")
        ? current.productName
        : (recognition.productName ?? current.productName),
      store: editedFields.current.has("store")
        ? current.store
        : (recognition.retailer ?? current.store),
      displayedPrice: editedFields.current.has("displayedPrice")
        ? current.displayedPrice
        : (recognition.displayedPrice ?? current.displayedPrice),
      availability: editedFields.current.has("availability")
        ? current.availability
        : recognition.availability,
    }));
    setPendingRecognition(null);
    setError(
      recognition.missingFields.length
        ? `Missing: ${formatMissingFields(recognition.missingFields)}. Upload another screenshot if it shows those fields.`
        : null,
    );
  }

  function addToWatchedItems() {
    const validationError = validateScreenshotProduct(screenshotUris, form);
    if (validationError) {
      setError(validationError);
      return;
    }

    addWatchedItem({
      id: `screenshot-${Date.now()}`,
      name: form.productName.trim(),
      store: form.store.trim(),
      currentPrice: form.displayedPrice.trim() || "See screenshot",
      targetPrice: `$${Number(form.targetPrice).toFixed(2)}`,
      alertEnabled: true,
      availability: form.availability,
      productUrl: form.productUrl.trim() || undefined,
      screenshotUri: screenshotUris[0],
      screenshotUris,
    });
    setSaved(true);
    setError(null);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <AuthenticatedHeader navigation={navigation} onLogout={onLogout} />
        <Text accessibilityRole="header" style={styles.title}>
          Track from Screenshot
        </Text>
        <Text style={styles.subtitle}>
          Choose a product screenshot and QuickCop will suggest visible details.
          Review and edit them before saving.
        </Text>

        <View style={styles.uploadCard}>
          {screenshotUris.length ? (
            <View style={styles.previewGrid}>
              {screenshotUris.map((uri, index) => (
                <View key={uri} style={styles.previewItem}>
                  <Image
                    accessibilityLabel={
                      index === 0
                        ? "Selected product screenshot"
                        : `Selected product screenshot ${index + 1}`
                    }
                    source={{ uri }}
                    style={styles.preview}
                  />
                  <View style={styles.previewActions}>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Replace screenshot ${index + 1}`}
                      onPress={() => selectScreenshots("replace", index)}
                    >
                      <Text style={styles.uploadAction}>Replace</Text>
                    </Pressable>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Remove screenshot ${index + 1}`}
                      onPress={() =>
                        setScreenshotUris((current) =>
                          current.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                    >
                      <Text style={styles.removeAction}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <>
              <Text style={styles.uploadTitle}>Choose product screenshot</Text>
              <Text style={styles.uploadText}>
                The screenshot is analyzed securely by the QuickCop backend.
              </Text>
            </>
          )}
          <Pressable
            accessibilityLabel="Choose product screenshot"
            accessibilityRole="button"
            disabled={screenshotUris.length >= 5}
            onPress={() => void selectScreenshots("add")}
          >
            <Text style={styles.uploadAction}>
              {screenshotUris.length < 5
                ? "Add screenshots"
                : "Maximum 5 screenshots selected"}
            </Text>
          </Pressable>
        </View>

        {pendingRecognition && (
          <Pressable
            accessibilityRole="button"
            onPress={() => applyRecognition(pendingRecognition)}
            style={styles.confirmButton}
          >
            <Text style={styles.confirmButtonText}>
              Use combined result anyway
            </Text>
          </Pressable>
        )}

        <View style={styles.formCard}>
          <Text style={styles.formTitle}>Product details</Text>
          <Text style={styles.reviewText}>
            Review the suggestions below. Every value is editable before you add
            this item.
          </Text>
          <TextInput
            accessibilityLabel="Product name"
            onChangeText={(value) => updateForm("productName", value)}
            placeholder="Product name"
            placeholderTextColor="#777"
            style={styles.input}
            value={form.productName}
          />
          <TextInput
            accessibilityLabel="Store or website"
            onChangeText={(value) => updateForm("store", value)}
            placeholder="Store or website"
            placeholderTextColor="#777"
            style={styles.input}
            value={form.store}
          />
          <TextInput
            accessibilityLabel="Product URL"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            onChangeText={(value) => updateForm("productUrl", value)}
            placeholder="Product URL (optional)"
            placeholderTextColor="#777"
            style={styles.input}
            value={form.productUrl}
          />
          <TextInput
            accessibilityLabel="Displayed screenshot price"
            onChangeText={(value) => updateForm("displayedPrice", value)}
            placeholder="Displayed price (optional)"
            placeholderTextColor="#777"
            style={styles.input}
            value={form.displayedPrice}
          />
          <TextInput
            accessibilityLabel="Availability"
            onChangeText={(value) =>
              updateForm("availability", normalizeAvailability(value))
            }
            placeholder="Availability (optional)"
            placeholderTextColor="#777"
            style={styles.input}
            value={form.availability === "unknown" ? "" : form.availability}
          />
          <TextInput
            accessibilityLabel="Target price"
            inputMode="decimal"
            keyboardType="decimal-pad"
            onChangeText={(value) => updateForm("targetPrice", value)}
            placeholder="Target price"
            placeholderTextColor="#777"
            style={styles.input}
            value={form.targetPrice}
          />
        </View>

        {error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {error}
          </Text>
        )}
        {saved && (
          <Text accessibilityLiveRegion="polite" style={styles.success}>
            Added locally. Open Watched Items to see it.
          </Text>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={isAnalyzing}
          onPress={addToWatchedItems}
          style={styles.primaryButton}
        >
          <Text style={styles.primaryButtonText}>
            {isAnalyzing
              ? `Analyzing ${screenshotUris.length} screenshot${screenshotUris.length === 1 ? "" : "s"}… ${analysisElapsedSeconds}s`
              : "Review and add to Watched Items"}
          </Text>
        </Pressable>
        {isAnalyzing && (
          <Text style={styles.progressText}>
            Gemini is checking the images together. This usually takes 5–10
            seconds; you can continue editing after the result arrives.
          </Text>
        )}
        <Text style={styles.note}>
          Screenshot items are saved on this device.
        </Text>
        {saved && navigation && (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              (navigation.push ?? navigation.replace)("/watched-items")
            }
            style={styles.primaryButton}
          >
            <Text style={styles.primaryButtonText}>View Watched Items</Text>
          </Pressable>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { backgroundColor: theme.background, flex: 1 },
    content: { padding: 20, paddingBottom: 48 },
    title: {
      color: theme.text,
      fontSize: 30,
      fontWeight: "700",
      marginBottom: 8,
    },
    subtitle: {
      color: theme.mutedText,
      fontSize: 16,
      lineHeight: 22,
      marginBottom: 22,
    },
    uploadCard: {
      alignItems: "center",
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      minHeight: 170,
      justifyContent: "center",
      marginBottom: 18,
      overflow: "hidden",
      padding: 18,
    },
    uploadTitle: {
      color: theme.text,
      fontSize: 17,
      fontWeight: "600",
      marginBottom: 8,
    },
    uploadText: { color: theme.mutedText, fontSize: 14, textAlign: "center" },
    uploadAction: {
      color: "#79DCA0",
      fontSize: 15,
      fontWeight: "700",
      marginTop: 14,
    },
    preview: { height: 220, resizeMode: "contain", width: "100%" },
    previewGrid: { gap: 12, width: "100%" },
    previewItem: {
      borderBottomColor: theme.border,
      borderBottomWidth: 1,
      paddingBottom: 10,
      width: "100%",
    },
    previewActions: { flexDirection: "row", gap: 18, justifyContent: "center" },
    removeAction: {
      color: "#ff8b8b",
      fontSize: 15,
      fontWeight: "700",
      marginTop: 14,
    },
    formCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: 16,
    },
    formTitle: {
      color: theme.text,
      fontSize: 18,
      fontWeight: "600",
      marginBottom: 14,
    },
    reviewText: {
      color: theme.mutedText,
      fontSize: 14,
      lineHeight: 20,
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
    error: { color: "#ff8b8b", fontSize: 14, marginTop: 14 },
    success: { color: "#79DCA0", fontSize: 14, marginTop: 14 },
    primaryButton: {
      alignItems: "center",
      backgroundColor: "#2E8B57",
      borderRadius: 8,
      marginTop: 20,
      paddingVertical: 14,
    },
    primaryButtonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
    confirmButton: {
      alignItems: "center",
      borderColor: "#d4a72c",
      borderRadius: 8,
      borderWidth: 1,
      marginTop: 14,
      paddingVertical: 12,
    },
    confirmButtonText: { color: "#f2d675", fontSize: 14, fontWeight: "700" },
    progressText: {
      color: theme.mutedText,
      fontSize: 13,
      lineHeight: 19,
      marginTop: 10,
      textAlign: "center",
    },
    note: {
      color: "#777",
      fontSize: 12,
      lineHeight: 18,
      marginTop: 12,
      textAlign: "center",
    },
  });

function normalizeAvailability(value: string): ScreenshotAvailability {
  const normalized = value
    .trim()
    .toLowerCase()
    .replaceAll(" ", "_")
    .replaceAll("-", "_");
  if (
    normalized === "in_stock" ||
    normalized === "out_of_stock" ||
    normalized === "limited"
  ) {
    return normalized;
  }
  return "unknown";
}

function formatMissingFields(fields: ScreenshotRecognition["missingFields"]) {
  return fields
    .map((field) =>
      field === "productName"
        ? "product name"
        : field === "displayedPrice"
          ? "displayed price"
          : field === "retailer"
            ? "retailer"
            : "availability",
    )
    .join(", ");
}
