import { useRouter } from "expo-router";
import { Pressable, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { QuietHoursContainer } from "../../features/product-alerts/QuietHoursContainer";

export default function QuietHoursRoute() {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#000" }}>
      <Pressable accessibilityRole="button" onPress={() => router.back()}>
        <Text style={{ color: "#79DCA0", padding: 16 }}>Back</Text>
      </Pressable>
      {process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED === "true" ? (
        <QuietHoursContainer />
      ) : (
        <Text style={{ color: "#fff", padding: 20 }}>
          Quiet hours are unavailable.
        </Text>
      )}
    </SafeAreaView>
  );
}
