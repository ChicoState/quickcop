import { useRouter } from "expo-router";

import { useAuth } from "../../../features/auth/AuthProvider";
import { PopularProductsScreen } from "../../../features/popular-products/PopularProductsScreen";

export default function PopularProductsRoute() {
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <PopularProductsScreen
      navigation={{ replace: (route) => router.replace(route as never) }}
      onLogout={async () => {
        await logout();
      }}
    />
  );
}
