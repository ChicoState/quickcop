import { useTheme, type Theme } from "../settings/ThemeProvider";
import { StyleSheet, Switch, Text, View } from "react-native";
import type { Product } from "../api/productsClient";

export function ProductWatchSwitch({
  product,
  disabled,
  onChange,
}: {
  product: Product;
  disabled: boolean;
  onChange: (id: string, watched: boolean) => Promise<void>;
}) {
  const styles = createStyles(useTheme().theme);
  return (
    <View style={styles.control}>
      <Text style={styles.label}>Watch</Text>
      <Switch
        accessibilityLabel={`Watch ${product.name}`}
        disabled={disabled}
        onValueChange={(watched) => void onChange(product.id, watched)}
        value={product.watched === true}
      />
    </View>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    control: {
      alignItems: "center",
      flexDirection: "row",
      justifyContent: "flex-end",
    },
    label: { color: theme.mutedText, fontSize: 14 },
  });
