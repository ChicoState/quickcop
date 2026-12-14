import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  loadQuietHours,
  saveQuietHours,
  type QuietHours,
} from "../api/productAlertClient";
import { QuietHoursEditor } from "./QuietHoursEditor";

type State =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; settings: QuietHours };
export function QuietHoursContainer() {
  const [state, setState] = useState<State>({ status: "loading" });
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const current = ++requestId.current;
    setState({ status: "loading" });
    const settings = await loadQuietHours();
    if (current === requestId.current)
      setState(settings ? { status: "ready", settings } : { status: "error" });
  }, []);
  useEffect(() => {
    void load();
    return () => {
      requestId.current++;
    };
  }, [load]);
  if (state.status === "loading")
    return <ActivityIndicator accessibilityLabel="Loading quiet hours" />;
  if (state.status === "error")
    return (
      <View style={styles.error}>
        <Text style={styles.text}>Unable to load quiet hours. Try again.</Text>
        <Pressable accessibilityRole="button" onPress={() => void load()}>
          <Text style={styles.retry}>Retry</Text>
        </Pressable>
      </View>
    );
  return <QuietHoursEditor initial={state.settings} onSave={saveQuietHours} />;
}

const styles = StyleSheet.create({
  error: { padding: 20 },
  text: { color: "#fff" },
  retry: { color: "#79DCA0", paddingVertical: 12 },
});
