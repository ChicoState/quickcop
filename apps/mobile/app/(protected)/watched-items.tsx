import { useIsFocused, useRouter } from "expo-router";

import { WatchedItemsScreen } from "../../features/watched-items/WatchedItemsScreen";
import { useAuth } from "../../features/auth/AuthProvider";

export default function WatchedItemsRoute() {
  const router = useRouter();
  const active = useIsFocused();
  const { logout } = useAuth();

  return (
    <WatchedItemsScreen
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
