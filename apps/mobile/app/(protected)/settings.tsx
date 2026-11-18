import { useRouter } from "expo-router";

import { useAuth } from "../../features/auth/AuthProvider";
import { SettingsScreen } from "../../features/settings/SettingsScreen";

export default function SettingsRoute() {
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <SettingsScreen
      navigation={{
        push: (route) => router.push(`/(protected)${route}` as never),
        replace: (route) => router.replace(route as never),
      }}
      onLogout={async () => {
        await logout();
        router.replace("/(public)");
      }}
    />
  );
}
