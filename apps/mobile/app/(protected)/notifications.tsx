import { useRouter } from "expo-router";

import { NotificationsContainer } from "../../features/notifications/NotificationsContainer";

export default function NotificationsRoute() {
  const router = useRouter();

  return (
    <NotificationsContainer
      onManageDeliveryPreferences={() => router.push("/(protected)/account")}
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
