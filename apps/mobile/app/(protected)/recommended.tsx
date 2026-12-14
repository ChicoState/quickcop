import { useIsFocused, useRouter } from "expo-router";

import { RecommendedProductsScreen } from "../../features/recommended-products/RecommendedProductsScreen";
import { useAuth } from "../../features/auth/AuthProvider";

export default function RecommendedProductsRoute() {
  const router = useRouter();
  const active = useIsFocused();
  const { logout } = useAuth();

  return (
    <RecommendedProductsScreen
      active={active}
      navigation={{
        push: (route) => router.push(`/(protected)${route}` as never),
        replace: (route) => router.replace(route as never),
      }}
      onLogout={async () => {
        await logout();
      }}
    />
  );
}
