import { useIsFocused, useRouter } from "expo-router";

import { useAuth } from "../../../features/auth/AuthProvider";
import { PopularProductsScreen } from "../../../features/popular-products/PopularProductsScreen";

export default function PopularProductsRoute() {
  const router = useRouter();
  const active = useIsFocused();
  const { logout } = useAuth();

  return (
    <PopularProductsScreen
      active={active}
      navigation={{
        push: (route) => router.push(`/(protected)${route}` as never),
        replace: (route) => router.replace(route as never),
      }}
      onLogout={async () => {
        await logout();
      }}
      onCreateAlert={
        process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED === "true"
          ? (productId, productName) =>
              router.push({
                pathname: "/(protected)/create-alert",
                params: { productId, productName },
              } as never)
          : undefined
      }
    />
  );
}
