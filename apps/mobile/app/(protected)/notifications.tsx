import { useRouter } from "expo-router";

import { useAuth } from "../../features/auth/AuthProvider";
import { NotificationsContainer } from "../../features/notifications/NotificationsContainer";

export default function NotificationsRoute() {
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <NotificationsContainer
      onManageDeliveryPreferences={() =>
        router.push({
          pathname: "/(protected)/account",
          params: { section: "alerts" },
        })
      }
      onLogout={async () => {
        await logout();
      }}
      navigation={{
        push: (route) => router.push(`/(protected)${route}` as never),
        replace: (route) => router.replace(route as never),
      }}
      onManageSavedAlerts={
        process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED === "true"
          ? () => router.push("/(protected)/saved-alerts" as never)
          : undefined
      }
      onManageQuietHours={
        process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED === "true"
          ? () => router.push("/(protected)/quiet-hours" as never)
          : undefined
      }
    />
  );
}
