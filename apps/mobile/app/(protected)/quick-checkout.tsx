import { useRouter } from "expo-router";

import { useAuth } from "../../features/auth/AuthProvider";
import { QuickCheckoutScreen } from "../../features/quick-checkout/QuickCheckoutScreen";

export default function QuickCheckoutRoute() {
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <QuickCheckoutScreen
      navigation={{ replace: (route) => router.replace(route as never) }}
      onLogout={async () => {
        await logout();
      }}
    />
  );
}
