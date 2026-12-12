import { useRouter } from "expo-router";

import { WatchedItemsScreen } from "../../features/watched-items/WatchedItemsScreen";
import { useAuth } from "../../features/auth/AuthProvider";

export default function WatchedItemsRoute() {
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <WatchedItemsScreen
      navigation={{ replace: (route) => router.replace(route as never) }}
      onLogout={async () => {
        await logout();
      }}
    />
  );
}
