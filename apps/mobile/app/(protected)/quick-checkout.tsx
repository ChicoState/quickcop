import { useRouter } from "expo-router";

import { useAuth } from "../../features/auth/AuthProvider";
import { QuickCheckoutScreen } from "../../features/quick-checkout/QuickCheckoutScreen";

export default function QuickCheckoutRoute() {
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <QuickCheckoutScreen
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
