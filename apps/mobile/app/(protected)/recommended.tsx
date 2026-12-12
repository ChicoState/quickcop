import { useRouter } from "expo-router";

import { RecommendedProductsScreen } from "../../features/recommended-products/RecommendedProductsScreen";
import { useAuth } from "../../features/auth/AuthProvider";

export default function RecommendedProductsRoute() {
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <RecommendedProductsScreen
      navigation={{ replace: (route) => router.replace(route as never) }}
      onLogout={async () => {
        await logout();
      }}
    />
  );
}
