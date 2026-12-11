import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import {
  createProductAlert,
  loadEligibleAlertStores,
} from "../api/productAlertClient";
import { AlertCreationForm, type AlertStore } from "./AlertCreationForm";
import { useAuth } from "../auth/AuthProvider";
import { loadAccount } from "../api/accountClient";
import type { AlertRequest, AlertSubmitResult } from "./AlertCreationForm";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; stores: AlertStore[] };

export function AlertCreationContainer({
  productId,
  productName,
  onCreated,
}: {
  productId: string;
  productName: string;
  onCreated: () => void;
}) {
  const { enablePush } = useAuth();
  const [state, setState] = useState<State>({ status: "loading" });
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const current = ++requestId.current;
    setState({ status: "loading" });
    const stores = await loadEligibleAlertStores(productId);
    if (current !== requestId.current) return;
    setState(
      stores === null ? { status: "error" } : { status: "ready", stores },
    );
  }, [productId]);
  useEffect(() => {
    void load();
    return () => {
      requestId.current++;
    };
  }, [load]);
  if (state.status === "loading")
    return <ActivityIndicator accessibilityLabel="Loading alert stores" />;
  if (state.status === "error")
    return (
      <View>
        <Text>Unable to load eligible stores. Try again.</Text>
        <Pressable accessibilityRole="button" onPress={() => void load()}>
          <Text>Retry</Text>
        </Pressable>
      </View>
    );
  async function submit(input: AlertRequest): Promise<AlertSubmitResult> {
    if (
      process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED === "true" &&
      input.channels.includes("push")
    ) {
      const registration = await enablePush(true);
      if (registration === "permission_denied") return "push_permission_denied";
      if (registration !== "registered") return "error";
      const account = await loadAccount();
      if (!account.ok) return "error";
      const preference =
        input.type === "price"
          ? account.data.notificationPreferences.priceChange
          : account.data.notificationPreferences.restock;
      if (!preference.push) return "push_preference_disabled";
    }
    return createProductAlert(input);
  }
  return (
    <AlertCreationForm
      productId={productId}
      productName={productName}
      stores={state.stores}
      onSubmit={submit}
      onCreated={onCreated}
    />
  );
}
