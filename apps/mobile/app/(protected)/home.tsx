import { useIsFocused, useRouter } from "expo-router";

import { useAuth } from "../../features/auth/AuthProvider";
import { HomeScreen } from "../../features/home/HomeScreen";

export default function HomeRoute() {
  const router = useRouter();
  const active = useIsFocused();
  const { logout } = useAuth();

  return (
    <HomeScreen
      active={active}
      navigation={{
        push: (route) => router.push(`/(protected)${route}` as never),
        replace: (route) => router.replace(route as never),
      }}
      onAccountInfo={() => router.push("/(protected)/account")}
      onLogout={async () => {
        await logout();
      }}
      onOpenNotifications={() => router.push("/(protected)/notifications")}
      onOpenWatchedItems={() => router.push("/(protected)/watched-items")}
      onOpenPopularProducts={() =>
        router.push("/(protected)/home/popular-products")
      }
    />
  );
}
