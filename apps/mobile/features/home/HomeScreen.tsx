import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  AuthenticatedHeader,
  type AuthenticatedNavigation,
} from "../navigation/AuthenticatedHeader";
import { CatalogProductCard } from "../products/CatalogProductCard";
import { ProductCatalogStatus } from "../products/ProductCatalogStatus";
import {
  orderRecommendedProducts,
  useProductCatalog,
} from "../products/useProductCatalog";

type HomeScreenProps = {
  active?: boolean;
  navigation?: AuthenticatedNavigation;
  onAccountInfo?: () => void;
  onLogout: () => void | Promise<void>;
  onOpenNotifications: () => void;
  onOpenWatchedItems?: () => void;
  onOpenPopularProducts?: () => void;
};

export function HomeScreen({
  active,
  navigation,
  onAccountInfo,
  onLogout,
  onOpenNotifications,
  onOpenWatchedItems = () => undefined,
  onOpenPopularProducts = () => undefined,
}: HomeScreenProps) {
  const { result, retry } = useProductCatalog({
    active,
    refreshWatchedStock: true,
  });
  const products = result?.ok ? result.data : [];
  const watchedProducts = products.filter((product) => product.watched);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <AuthenticatedHeader
          navigation={navigation}
          onLogout={onLogout}
          onNavigate={(route) => {
            if (route === "/watched-items") onOpenWatchedItems();
            else if (route === "/home/popular-products")
              onOpenPopularProducts();
            else if (route === "/notifications") onOpenNotifications();
            else if (route === "/account" && onAccountInfo) onAccountInfo();
            else navigation?.replace(route);
          }}
        />

        {/* Home */}
        <Text style={styles.title}>Home</Text>

        {/* Watched Items */}
        <View style={styles.section} testID="home-watched-items">
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Watched Items</Text>
            <Pressable
              accessibilityLabel="View watched items"
              accessibilityRole="button"
              onPress={onOpenWatchedItems}
            >
              <Text style={styles.sectionAction}>Manage</Text>
            </Pressable>
          </View>

          {watchedProducts.length > 0 ? (
            <View style={styles.watchedList}>
              {watchedProducts.map((product) => (
                <CatalogProductCard key={product.id} product={product} />
              ))}
            </View>
          ) : result?.ok ? (
            <Text style={styles.emptyText}>No watched items yet</Text>
          ) : null}
        </View>

        {/* Recommended */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Recommended</Text>
          </View>
          <View style={styles.productRow}>
            {orderRecommendedProducts(products)
              .slice(0, 2)
              .map((product) => (
                <CatalogProductCard
                  key={product.id}
                  layout="grid"
                  product={product}
                />
              ))}
          </View>
        </View>

        {/* Popular */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Popular</Text>
            <Pressable
              accessibilityLabel="View popular products"
              accessibilityRole="button"
              onPress={onOpenPopularProducts}
            >
              <Text style={styles.sectionAction}>See all</Text>
            </Pressable>
          </View>

          {products.length > 0 ? (
            <View style={styles.productRow}>
              {products.slice(0, 2).map((product) => (
                <CatalogProductCard
                  key={product.id}
                  layout="grid"
                  product={product}
                />
              ))}
            </View>
          ) : (
            <ProductCatalogStatus result={result} onRetry={retry} />
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#000",
  },

  content: {
    padding: 20,
  },

  title: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "700",
    marginBottom: 28,
  },

  section: {
    marginBottom: 32,
  },

  sectionTitle: {
    color: "#fff",
    fontSize: 21,
    fontWeight: "600",
  },

  sectionHeader: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 14,
  },

  sectionAction: {
    color: "#79DCA0",
    fontSize: 14,
    fontWeight: "600",
  },

  emptyText: {
    color: "#aaa",
    fontSize: 15,
  },

  watchedList: {
    gap: 12,
  },

  productRow: {
    flexDirection: "row",
    gap: 14,
  },
});
