import { useRouter } from "expo-router";

import { useAuth } from "../../features/auth/AuthProvider";
import { SettingsScreen } from "../../features/settings/SettingsScreen";

export default function SettingsRoute() {
  const router = useRouter();
  const { logout, logoutState } = useAuth();

  return (
    <SettingsScreen
      logoutPending={logoutState === "pending"}
      navigation={{
        push: (route) => router.push(`/(protected)${route}` as never),
        replace: (route) => router.replace(route as never),
      }}
      onAccountInfo={() => router.push("/(protected)/account")}
      onNotifications={() =>
        router.push({
          pathname: "/(protected)/account",
          params: { section: "alerts" },
        })
      }
      onLogout={async () => {
        await logout();
      }}
    />
  );
}
