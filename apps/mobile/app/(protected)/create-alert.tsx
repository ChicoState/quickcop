import { useLocalSearchParams, useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AlertCreationContainer } from "../../features/product-alerts/AlertCreationContainer";

export default function CreateAlertRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    productId?: string;
    productName?: string;
  }>();
  const validId =
    typeof params.productId === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      params.productId,
    );
  const validName =
    typeof params.productName === "string" &&
    params.productName.trim().length > 0 &&
    params.productName.length <= 200;
  if (
    process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED !== "true" ||
    !validId ||
    !validName
  ) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: "#000", padding: 20 }}>
        <Text style={{ color: "#fff" }}>Alert creation is unavailable.</Text>
        <Pressable accessibilityRole="button" onPress={() => router.back()}>
          <Text style={{ color: "#79DCA0", paddingVertical: 16 }}>Go back</Text>
        </Pressable>
      </SafeAreaView>
    );
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#000" }}>
      <View style={{ paddingHorizontal: 20 }}>
        <Pressable accessibilityRole="button" onPress={() => router.back()}>
          <Text style={{ color: "#79DCA0", paddingVertical: 12 }}>Back</Text>
        </Pressable>
      </View>
      <AlertCreationContainer
        productId={params.productId!}
        productName={params.productName!}
        onCreated={() => router.back()}
      />
    </SafeAreaView>
  );
}
