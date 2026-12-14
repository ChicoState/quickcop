import { useTheme, type Theme } from "../settings/ThemeProvider";
import { useState } from "react";
import {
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
import { CatalogProductCard } from "./CatalogProductCard";
import { ProductCatalogStatus } from "./ProductCatalogStatus";
import { ProductWatchSwitch } from "./ProductWatchSwitch";
import {
  orderRecommendedProducts,
  useProductCatalog,
} from "./useProductCatalog";

export type ProductCatalogNavigationProps = {
  active?: boolean;
  navigation?: AuthenticatedNavigation;
  onLogout?: () => void | Promise<void>;
  onCreateAlert?: (productId: string, productName: string) => void;
};

type ProductCatalogScreenProps = ProductCatalogNavigationProps & {
  collection: "Popular" | "Recommended";
};

export function ProductCatalogScreen({
  collection,
  active,
  navigation,
  onLogout,
  onCreateAlert,
}: ProductCatalogScreenProps) {
  const styles = createStyles(useTheme().theme);
  const [search, setSearch] = useState("");
  const { result, retry, pending, updateWatch, watchError } = useProductCatalog(
    { active },
  );
  const products = result?.ok ? result.data : [];
  const isRecommended = collection === "Recommended";
  const catalog = isRecommended ? orderRecommendedProducts(products) : products;
  const searchTerm = search.trim().toLowerCase();
  const filteredProducts = catalog.filter(
    (product) =>
      product.name.toLowerCase().includes(searchTerm) ||
      product.store.toLowerCase().includes(searchTerm),
  );

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <AuthenticatedHeader navigation={navigation} onLogout={onLogout} />
        <Text accessibilityRole="header" style={styles.title}>
          {collection} Products
        </Text>
        <Text style={styles.subtitle}>
          {isRecommended
            ? "Browse tracked products with in-stock items first."
            : "Live stock status from tracked stores."}
        </Text>

        <TextInput
          accessibilityLabel={`Search ${collection.toLowerCase()} products`}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setSearch}
          placeholder="Search products or stores"
          placeholderTextColor="#888"
          style={styles.searchInput}
          value={search}
        />

        <View style={styles.productList}>
          {watchError ? (
            <Text accessibilityLiveRegion="polite" style={styles.error}>
              {watchError}
            </Text>
          ) : null}
          {products.length === 0 ? (
            <ProductCatalogStatus result={result} onRetry={retry} />
          ) : filteredProducts.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No products found</Text>
              <Text style={styles.emptyText}>Try another search.</Text>
            </View>
          ) : (
            filteredProducts.map((product) => (
              <View key={product.id}>
                <CatalogProductCard product={product} />
                {onCreateAlert && product.catalogId ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Create alert for ${product.name}`}
                    onPress={() =>
                      onCreateAlert(product.catalogId!, product.name)
                    }
                    style={styles.alertButton}
                  >
                    <Text style={styles.alertButtonText}>Create alert</Text>
                  </Pressable>
                ) : null}
                <ProductWatchSwitch
                  product={product}
                  disabled={pending.includes(product.id)}
                  onChange={updateWatch}
                />
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    alertButton: {
      alignSelf: "flex-start",
      paddingVertical: 12,
      paddingHorizontal: 4,
    },
    alertButtonText: { color: "#79DCA0", fontSize: 15, fontWeight: "600" },
    error: { color: "#ffb4ab" },
    screen: { flex: 1, backgroundColor: theme.background },
    content: { padding: 20, paddingBottom: 32 },
    title: { color: theme.text, fontSize: 30, fontWeight: "700" },
    subtitle: {
      color: theme.mutedText,
      fontSize: 15,
      lineHeight: 22,
      marginTop: 8,
    },
    searchInput: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 10,
      borderWidth: 1,
      color: theme.text,
      fontSize: 16,
      marginTop: 24,
      paddingHorizontal: 14,
      paddingVertical: 13,
    },
    productList: { gap: 12, marginTop: 20 },
    emptyCard: {
      alignItems: "center",
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: 24,
    },
    emptyTitle: { color: theme.text, fontSize: 17, fontWeight: "600" },
    emptyText: { color: theme.mutedText, fontSize: 14, marginTop: 6 },
  });
