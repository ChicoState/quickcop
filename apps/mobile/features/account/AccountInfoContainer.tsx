import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  loadAccount,
  saveAccount,
  saveNotificationPreference,
  type FailureKind,
} from "../api/accountClient";
import { AccountInfoScreen } from "./AccountInfoScreen";
import { getPushAvailability } from "./pushAvailability";
import { accountStyles } from "./styles";
import { useTheme } from "../settings/ThemeProvider";
import type { AccountInfo, AccountProfileChanges } from "./types";

type State =
  | { status: "loading" }
  | { status: "ready"; account: AccountInfo }
  | { status: "error"; kind: FailureKind };

export function AccountInfoContainer({
  header,
  onUnauthorized,
  openAlertPreferences,
  getPushAvailability: resolvePushAvailability = getPushAvailability,
}: {
  header?: ReactNode;
  onUnauthorized: () => void;
  openAlertPreferences?: boolean;
  getPushAvailability?: () => Promise<AccountInfo["pushAvailability"]>;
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

  const handleSave = useCallback(async (next: AccountProfileChanges) => {
    await saveAccount(next);
    if (!mountedRef.current) return;
    setState((current) => {
      if (current.status !== "ready") return current;
      return {
        status: "ready",
        account: {
          ...current.account,
          ...next,
          pendingEmail:
            next.email === undefined
              ? current.account.pendingEmail
              : next.email === current.account.verifiedEmail
                ? null
                : next.email,
        },
      };
    });
  }, []);

  if (state.status !== "ready") {
    return (
      <SafeAreaView
        style={[accountStyles.screen, { backgroundColor: theme.background }]}
      >
        <View style={accountStyles.content}>
          {header}
          {state.status === "loading" ? (
            <ActivityIndicator accessibilityLabel="Loading account" />
          ) : (
            <>
              <Text style={[accountStyles.helper, { color: theme.mutedText }]}>
                {state.kind === "configuration"
                  ? "The account service is not configured. Set EXPO_PUBLIC_API_URL and restart Expo."
                  : state.kind === "network"
                    ? "Unable to connect to the account service. Make sure the NestJS backend is running, then try again."
                    : "The account service returned an error. Try again."}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void load()}
                style={[accountStyles.button, { backgroundColor: theme.text }]}
              >
                <Text
                  style={[
                    accountStyles.buttonText,
                    { color: theme.background },
                  ]}
                >
                  Retry
                </Text>
              </Pressable>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <AccountInfoScreen
      account={state.account}
      header={header}
      onSave={handleSave}
      onSavePreference={saveNotificationPreference}
      openAlertPreferences={openAlertPreferences}
    />
  );
}
