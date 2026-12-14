import { useTheme, type Theme } from "../settings/ThemeProvider";
import { Pressable, StyleSheet, Text, View } from "react-native";

import type { Result } from "../api/accountClient";
import type { Product } from "../api/productsClient";

export function ProductCatalogStatus({
  result,
  onRetry,
}: {
  result: Result<Product[]> | null;
  onRetry: () => void;
}) {
  const styles = createStyles(useTheme().theme);
  if (result?.ok && result.data.length > 0) return null;

  const message = !result
    ? "Loading products..."
    : result.ok
      ? "No products are available right now."
      : "Unable to load products right now.";

  return (
    <View>
      <Text accessibilityLiveRegion="polite" style={styles.message}>
        {message}
      </Text>
      {result && !result.ok && (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={styles.retry}
        >
          <Text style={styles.retryLabel}>Try again</Text>
        </Pressable>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    message: { color: theme.mutedText, fontSize: 15 },
    retry: { alignSelf: "flex-start", justifyContent: "center", minHeight: 44 },
    retryLabel: { color: "#79DCA0", fontSize: 14, fontWeight: "600" },
  });
