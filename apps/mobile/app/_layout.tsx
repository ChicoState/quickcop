import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { ConfigurationErrorScreen } from "../features/auth/ConfigurationErrorScreen";
import { AuthProvider, useAuth } from "../features/auth/AuthProvider";
import { WatchedItemsProvider } from "../features/watched-items/WatchedItemsContext";
import { supabaseConfigError } from "../lib/supabase";
import { loadCart } from "../features/cart/cartStore";
import { ThemeProvider, useTheme } from "../features/settings/ThemeProvider";

if (Platform.OS === "android") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

function RootNavigator() {
  const { preference } = useTheme();
  const { authState, logoutState, retrySessionRestore } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const response = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (
      !response ||
      authState.status !== "authenticated" ||
      logoutState !== "idle" ||
      segments[0] !== "(protected)"
    )
      return;
    Notifications.clearLastNotificationResponse();
    router.push("/(protected)/notifications");
  }, [response, authState.status, logoutState, segments, router]);

  useEffect(() => {
    void loadCart();
  }, []);

  useEffect(() => {
    if (authState.status === "loading" || authState.status === "error") return;

    const inProtectedRoutes = segments[0] === "(protected)";
    const inPublicRoutes = segments[0] === "(public)";

    if (logoutState === "pending") return;

    if (logoutState === "succeeded" || logoutState === "failed") {
      if (!inPublicRoutes) {
        router.replace({
          pathname: "/(public)",
          params: logoutState === "failed" ? { logout: "failed" } : undefined,
        });
      }
      return;
    }

    if (authState.status === "authenticated" && !inProtectedRoutes) {
      router.replace("/(protected)/home");
    } else if (authState.status === "unauthenticated" && !inPublicRoutes) {
      router.replace("/(public)");
    }
  }, [authState, logoutState, router, segments]);

  if (authState.status === "loading") return null;

  if (authState.status === "error") {
    return (
      <ConfigurationErrorScreen
        message={authState.message}
        onRetry={retrySessionRestore}
      />
    );
  }

  const userId =
    authState.status === "authenticated" ? authState.session.user.id : null;

  return (
    <WatchedItemsProvider
      key={userId}
      accessToken={
        authState.status === "authenticated"
          ? authState.session.access_token
          : undefined
      }
    >
      <StatusBar style={preference === "light" ? "dark" : "light"} />
      <Stack screenOptions={{ headerShown: false }} />
    </WatchedItemsProvider>
  );
}

export default function RootLayout() {
  if (supabaseConfigError) {
    return <ConfigurationErrorScreen message={supabaseConfigError.message} />;
  }

  return (
    <AuthProvider>
      <ThemeProvider>
        <RootNavigator />
      </ThemeProvider>
    </AuthProvider>
  );
}
