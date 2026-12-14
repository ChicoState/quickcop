import { useTheme, type Theme } from "../settings/ThemeProvider";
import { Image } from "expo-image";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { ImageSourcePropType } from "react-native";
import { addCartItem } from "../cart/cartStore";

type ProductCardProps = {
  layout?: "row" | "grid";
  name: string;
  store: string;
  price: string;
  targetPrice?: string;
  available?: boolean | null;
  stockStatus?: "in_stock" | "out_of_stock" | "unknown";
  imageUrl?: string | null;
  localImage?: ImageSourcePropType;
  onAddToCart?: () => void;
};

export function ProductCard({
  layout = "row",
  name,
  store,
  price,
  targetPrice,
  available,
  stockStatus,
  imageUrl,
  localImage,
  onAddToCart,
}: ProductCardProps) {
  const styles = createStyles(useTheme().theme);
  const isGrid = layout === "grid";
  const imageSource = localImage ?? (imageUrl ? { uri: imageUrl } : null);

  return (
    <View style={[styles.productCard, isGrid && styles.gridProductCard]}>
      <View
        style={[styles.imagePlaceholder, isGrid && styles.gridImagePlaceholder]}
      >
        {imageSource ? (
          <Image
            accessibilityLabel={`${name} product image`}
            contentFit="cover"
            source={imageSource}
            style={styles.image}
          />
        ) : (
          <Text style={styles.imagePlaceholderText}>IMG</Text>
        )}
      </View>
      <View
        style={[styles.productDetails, isGrid && styles.gridProductDetails]}
      >
        <Text style={[styles.productName, isGrid && styles.gridProductName]}>
          {name}
        </Text>
        <Text style={[styles.store, isGrid && styles.gridStore]}>{store}</Text>
        {targetPrice ? (
          <View style={styles.priceSummary}>
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Current price</Text>
              <Text style={styles.currentPrice}>{price}</Text>
            </View>
            <View style={styles.priceRow}>
              <Text style={styles.priceLabel}>Your target</Text>
              <Text style={styles.targetPrice}>{targetPrice}</Text>
            </View>
          </View>
        ) : (
          <Text style={[styles.price, isGrid && styles.gridPrice]}>
            {price}
          </Text>
        )}
        {available !== undefined && (
          <View
            style={[
              styles.stockBadge,
              stockStatus === "unknown" || available === null
                ? styles.unknownStockBadge
                : available
                  ? styles.inStockBadge
                  : styles.outOfStockBadge,
            ]}
          >
            <Text style={styles.stockBadgeText}>
              {stockStatus === "unknown" || available === null
                ? "Stock unknown"
                : available
                  ? "In Stock"
                  : "Out of Stock"}
            </Text>
          </View>
        )}
        {onAddToCart && (
          <Pressable
            accessibilityLabel={`Add ${name} to cart`}
            accessibilityRole="button"
            onPress={onAddToCart}
            style={styles.addButton}
          >
            <Text style={styles.addButtonText}>Add to cart</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    productCard: {
      alignItems: "center",
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: "row",
      padding: 14,
    },
    gridProductCard: {
      alignItems: "stretch",
      flex: 1,
      flexDirection: "column",
      padding: 12,
    },
    imagePlaceholder: {
      alignItems: "center",
      backgroundColor: theme.border,
      borderRadius: 8,
      height: 72,
      justifyContent: "center",
      overflow: "hidden",
      width: 72,
    },
    gridImagePlaceholder: {
      height: 110,
      marginBottom: 12,
      width: "100%",
    },
    image: { height: "100%", width: "100%" },
    imagePlaceholderText: { color: "#777", fontSize: 12, fontWeight: "600" },
    productDetails: { flex: 1, marginLeft: 14 },
    gridProductDetails: { marginLeft: 0 },
    productName: {
      color: theme.text,
      fontSize: 16,
      fontWeight: "600",
      lineHeight: 22,
    },
    gridProductName: { marginBottom: 4 },
    store: { color: theme.mutedText, fontSize: 14, marginTop: 4 },
    gridStore: {
      color: theme.mutedText,
      fontSize: 13,
      marginBottom: 6,
      marginTop: 0,
    },
    priceSummary: { gap: 6, marginTop: 10 },
    priceRow: {
      alignItems: "baseline",
      flexDirection: "row",
      justifyContent: "space-between",
    },
    priceLabel: { color: theme.mutedText, fontSize: 12 },
    currentPrice: { color: theme.text, fontSize: 17, fontWeight: "700" },
    price: { color: "#79DCA0", fontSize: 17, fontWeight: "700", marginTop: 7 },
    gridPrice: { color: theme.text, marginTop: 0 },
    targetPrice: { color: "#79DCA0", fontSize: 15, fontWeight: "600" },
    stockBadge: {
      alignSelf: "flex-start",
      borderRadius: 6,
      marginTop: 7,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    unknownStockBadge: { backgroundColor: "#444" },
    inStockBadge: { backgroundColor: "#1d3a28" },
    outOfStockBadge: { backgroundColor: "#3a1d1d" },
    stockBadgeText: { color: "#fff", fontSize: 12, fontWeight: "600" },
    addButton: {
      alignSelf: "flex-start",
      backgroundColor: "#2E8B57",
      borderRadius: 6,
      marginTop: 10,
      paddingHorizontal: 10,
      paddingVertical: 7,
    },
    addButtonText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  });

export function productPriceToNumber(value: string) {
  const match = /^\$?((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$/.exec(
    value.trim(),
  );
  const price = match ? Number(match[1].replace(/,/g, "")) : NaN;
  return Number.isFinite(price) ? price : null;
}

export function addProductToCart({
  id,
  name,
  store,
  price,
  productUrl,
}: {
  id: string;
  name: string;
  store: string;
  price: string;
  productUrl?: string;
}) {
  addCartItem({
    id,
    name,
    retailer: store,
    price: productPriceToNumber(price),
    productUrl,
  });
}
