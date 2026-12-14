import { useLocalSearchParams, useRouter } from "expo-router";
import { Keyboard } from "react-native";

import { AccountInfoContainer } from "../../features/account/AccountInfoContainer";
import { useAuth } from "../../features/auth/AuthProvider";
import { AuthenticatedHeader } from "../../features/navigation/AuthenticatedHeader";

export default function AccountRoute() {
  const { section } = useLocalSearchParams<{ section?: string }>();
  const router = useRouter();
  const { logout } = useAuth();

  return (
    <AccountInfoContainer
      header={
        <AuthenticatedHeader
          navigation={{
            push: (route) => router.push(`/(protected)${route}` as never),
            replace: (route) => router.replace(route as never),
          }}
          onMenuOpen={Keyboard.dismiss}
          onLogout={async () => {
            await logout();
          }}
        />
      }
      openAlertPreferences={section === "alerts"}
      onUnauthorized={() => {
        void logout();
      }}
    />
  );
}
