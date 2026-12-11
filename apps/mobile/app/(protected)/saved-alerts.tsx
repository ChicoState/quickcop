import { useRouter } from "expo-router";
import { Pressable, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SavedProductAlerts } from "../../features/product-alerts/SavedProductAlerts";

export default function SavedAlertsRoute() {
  const router = useRouter();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#000" }}>
      <Pressable accessibilityRole="button" onPress={() => router.back()}>
        <Text style={{ color: "#79DCA0", padding: 16 }}>Back</Text>
      </Pressable>
      {process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED === "true" ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Manage store exclusions"
            onPress={() =>
              router.push("/(protected)/store-exclusions" as never)
            }
          >
            <Text
              style={{
                color: "#79DCA0",
                paddingHorizontal: 20,
                paddingBottom: 12,
              }}
            >
              Manage store exclusions
            </Text>
          </Pressable>
          <SavedProductAlerts />
        </>
      ) : (
        <Text style={{ color: "#fff", padding: 20 }}>
          Saved alerts are unavailable.
        </Text>
      )}
    </SafeAreaView>
  );
}
