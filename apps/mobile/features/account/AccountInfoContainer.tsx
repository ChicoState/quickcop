import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  loadAccount,
  saveAccount,
  type FailureKind,
} from "../api/accountClient";
import { AccountInfoScreen } from "./AccountInfoScreen";
import { getPushAvailability } from "./pushAvailability";
import type { AccountInfo } from "./types";
import type { AuthenticatedNavigation } from "../navigation/AuthenticatedHeader";
import { useTheme } from "../settings/ThemeProvider";

type State =
  | { status: "loading" }
  | { status: "ready"; account: AccountInfo }
  | { status: "error"; kind: FailureKind };

export function AccountInfoContainer({
  onUnauthorized,
  getPushAvailability: resolvePushAvailability = getPushAvailability,
  navigation,
  onLogout,
}: {
  onUnauthorized: () => void;
  getPushAvailability?: () => Promise<AccountInfo["pushAvailability"]>;
  navigation?: AuthenticatedNavigation;
  onLogout?: () => void | Promise<void>;
}) {
  const { theme } = useTheme();
  const [state, setState] = useState<State>({ status: "loading" });
  const unauthorizedRef = useRef(onUnauthorized);
  unauthorizedRef.current = onUnauthorized;
  const resolvePushAvailabilityRef = useRef(resolvePushAvailability);
  resolvePushAvailabilityRef.current = resolvePushAvailability;
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setState({ status: "loading" });

    try {
      const result = await loadAccount();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;

      if (result.ok) {
        let pushAvailability: AccountInfo["pushAvailability"] = "unavailable";
        try {
          pushAvailability = await resolvePushAvailabilityRef.current();
        } catch {
          // A capability check must not prevent account data from loading.
        }
        if (!mountedRef.current || requestId !== requestIdRef.current) return;
        setState({
          status: "ready",
          account: { ...result.data, pushAvailability },
        });
      } else if (result.failure.kind === "unauthorized") {
        unauthorizedRef.current();
      } else {
        setState({ status: "error", kind: result.failure.kind });
      }
    } catch {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setState({ status: "error", kind: "network" });
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void load();
    return () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    };
  }, [load]);

  const handleSave = useCallback(async (next: AccountInfo) => {
    await saveAccount(next);
    if (mountedRef.current) setState({ status: "ready", account: next });
  }, []);

  if (state.status === "loading") {
    return <ActivityIndicator accessibilityLabel="Loading account" />;
  }

  if (state.status === "error") {
    return (
      <SafeAreaView
        style={{ backgroundColor: theme.background, flex: 1, padding: 28 }}
      >
        <Text style={{ color: theme.text, fontSize: 22, fontWeight: "700" }}>
          We couldn't load your account
        </Text>
        <Text style={{ color: theme.mutedText, marginTop: 12 }}>
          {state.kind === "configuration"
            ? "The account service is not configured. Set EXPO_PUBLIC_API_URL and restart Expo."
            : state.kind === "network"
              ? "Unable to connect to the account service. Make sure the NestJS backend is running, then try again."
              : "The account service returned an error. Try again."}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Retry"
          onPress={() => void load()}
          style={{
            alignItems: "center",
            backgroundColor: theme.text,
            borderRadius: 4,
            justifyContent: "center",
            marginTop: 24,
            minHeight: 48,
          }}
        >
          <Text style={{ color: theme.background, fontWeight: "700" }}>
            Retry
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <AccountInfoScreen
      account={state.account}
      navigation={navigation}
      onLogout={onLogout}
      onSave={handleSave}
    />
  );
}
