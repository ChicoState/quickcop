import { useTheme, type Theme } from "../settings/ThemeProvider";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import type { ProductPreview } from "../api/productPreviewClient";
import type { Product } from "../api/productsClient";
import {
  AuthenticatedHeader,
  type AuthenticatedNavigation,
} from "../navigation/AuthenticatedHeader";
import { CatalogProductCard } from "../products/CatalogProductCard";
import { ProductCatalogStatus } from "../products/ProductCatalogStatus";
import { ProductWatchSwitch } from "../products/ProductWatchSwitch";
import { useProductCatalog } from "../products/useProductCatalog";

import { LocalWatchedItems } from "./LocalWatchedItems";
import { WatchedProductLinks } from "./WatchedProductLinks";

type WatchedItemsScreenProps = {
  active?: boolean;
  previewProduct?: (url: string) => Promise<ProductPreview>;
  navigation?: AuthenticatedNavigation;
  onLogout?: () => void | Promise<void>;
};

export function WatchedItemsScreen({
  active,
  previewProduct,
  navigation,
  onLogout,
}: WatchedItemsScreenProps) {
  const styles = createStyles(useTheme().theme);
  const { result, retry, pending, updateWatch, watchError } = useProductCatalog(
    { active, refreshWatchedStock: true },
  );
  const products = result?.ok ? result.data : [];
  const watched = products.filter((product) => product.watched);
  const unwatched = products.filter((product) => !product.watched);

  function renderProduct(product: Product) {
    return (
      <View key={product.id} style={styles.item}>
        <CatalogProductCard product={product} />
        <ProductWatchSwitch
          product={product}
          disabled={pending.includes(product.id)}
          onChange={updateWatch}
        />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <AuthenticatedHeader navigation={navigation} onLogout={onLogout} />
        <Text accessibilityRole="header" style={styles.title}>
          Watched Items
        </Text>
        {watchError ? (
          <Text accessibilityLiveRegion="polite" style={styles.error}>
            {watchError}
          </Text>
        ) : null}

        {products.length === 0 ? (
          <ProductCatalogStatus result={result} onRetry={retry} />
        ) : (
          <View testID="watched-products" style={styles.list}>
            {watched.length === 0 ? (
              <Text style={styles.message}>
                No watched catalog products yet
              </Text>
            ) : (
              watched.map(renderProduct)
            )}
          </View>
        )}
        <WatchedProductLinks
          previewProduct={previewProduct}
          navigation={navigation}
        />
        <LocalWatchedItems navigation={navigation} />
        {unwatched.length > 0 && (
          <View style={styles.list}>
            <Text accessibilityRole="header" style={styles.heading}>
              Available to watch
            </Text>
            {unwatched.map(renderProduct)}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    content: { padding: 20, paddingBottom: 40 },
    title: {
      color: theme.text,
      fontSize: 30,
      fontWeight: "700",
      marginBottom: 20,
    },
    heading: { color: theme.text, fontSize: 21, fontWeight: "600" },
    message: { color: theme.mutedText, fontSize: 15 },
    error: { color: "#ffb4ab", marginBottom: 12 },
    list: { gap: 12, marginBottom: 24 },
    item: { gap: 4 },
  });
