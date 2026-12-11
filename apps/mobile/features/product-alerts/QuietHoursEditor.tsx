import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import type { QuietHours } from "../api/productAlertClient";

type Channel = "push" | "email" | "sms";
type Range = { enabled: boolean; start: string; end: string };
const labels: Record<Channel, string> = {
  push: "Push notifications",
  email: "Email",
  sms: "SMS",
};
function formatTime(minutes: number | null, fallback: string): string {
  return minutes === null
    ? fallback
    : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}
function parseTime(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function initialRange(start: number | null, end: number | null): Range {
  return {
    enabled: start !== null && end !== null,
    start: formatTime(start, "22:00"),
    end: formatTime(end, "07:00"),
  };
}

export function QuietHoursEditor({
  initial,
  onSave,
}: {
  initial: QuietHours;
  onSave: (settings: QuietHours) => Promise<boolean>;
}) {
  const [timeZone, setTimeZone] = useState(initial.timeZone);
  const [ranges, setRanges] = useState<Record<Channel, Range>>({
    push: initialRange(initial.pushStartMinute, initial.pushEndMinute),
    email: initialRange(initial.emailStartMinute, initial.emailEndMinute),
    sms: initialRange(initial.smsStartMinute, initial.smsEndMinute),
  });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function update(channel: Channel, patch: Partial<Range>) {
    setRanges((current) => ({
      ...current,
      [channel]: { ...current[channel], ...patch },
    }));
  }
  async function save() {
    const zone = timeZone.trim();
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: zone });
    } catch {
      setMessage("Enter a valid time zone, such as America/Los_Angeles.");
      return;
    }
    const converted = {} as Record<Channel, [number | null, number | null]>;
    for (const channel of ["push", "email", "sms"] as const) {
      const range = ranges[channel];
      if (!range.enabled) {
        converted[channel] = [null, null];
        continue;
      }
      const start = parseTime(range.start);
      const end = parseTime(range.end);
      if (start === null || end === null || start === end) {
        setMessage(
          `Enter different ${labels[channel]} start and end times in 24-hour HH:MM format.`,
        );
        return;
      }
      converted[channel] = [start, end];
    }
    const settings: QuietHours = {
      timeZone: zone,
      pushStartMinute: converted.push[0],
      pushEndMinute: converted.push[1],
      emailStartMinute: converted.email[0],
      emailEndMinute: converted.email[1],
      smsStartMinute: converted.sms[0],
      smsEndMinute: converted.sms[1],
    };
    setMessage("");
    setBusy(true);
    try {
      const saved = await onSave(settings);
      if (mounted.current)
        setMessage(
          saved
            ? "Quiet hours saved."
            : "Could not save quiet hours. Try again.",
        );
    } catch {
      if (mounted.current) setMessage("Could not save quiet hours. Try again.");
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>
        Quiet hours
      </Text>
      <Text style={styles.hint}>
        Choose when to hold push notifications. Times use your selected time
        zone.
      </Text>
      <Text style={styles.label}>Time zone</Text>
      <TextInput
        accessibilityLabel="Time zone"
        autoCapitalize="none"
        autoCorrect={false}
        value={timeZone}
        onChangeText={setTimeZone}
        style={styles.input}
      />
      {(["push"] as const).map((channel) => (
        <View key={channel} style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.label}>{labels[channel]}</Text>
            <Switch
              accessibilityLabel={`${labels[channel]} quiet hours`}
              value={ranges[channel].enabled}
              onValueChange={(enabled) => update(channel, { enabled })}
            />
          </View>
          {ranges[channel].enabled ? (
            <View style={styles.times}>
              <View style={styles.field}>
                <Text style={styles.hint}>Start</Text>
                <TextInput
                  accessibilityLabel={`${labels[channel]} start time`}
                  value={ranges[channel].start}
                  onChangeText={(start) => update(channel, { start })}
                  placeholder="22:00"
                  placeholderTextColor="#888"
                  style={styles.input}
                />
              </View>
              <View style={styles.field}>
                <Text style={styles.hint}>End</Text>
                <TextInput
                  accessibilityLabel={`${labels[channel]} end time`}
                  value={ranges[channel].end}
                  onChangeText={(end) => update(channel, { end })}
                  placeholder="07:00"
                  placeholderTextColor="#888"
                  style={styles.input}
                />
              </View>
            </View>
          ) : (
            <Text style={styles.hint}>No quiet hours set.</Text>
          )}
        </View>
      ))}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={styles.message}>
          {message}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: busy }}
        disabled={busy}
        onPress={() => void save()}
        style={styles.button}
      >
        <Text style={styles.buttonText}>
          {busy ? "Saving…" : "Save quiet hours"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    backgroundColor: "#000",
    padding: 20,
    paddingBottom: 40,
    flexGrow: 1,
  },
  title: { color: "#fff", fontSize: 28, fontWeight: "700", marginBottom: 8 },
  hint: { color: "#aaa", fontSize: 14, lineHeight: 20 },
  label: { color: "#fff", fontSize: 16, fontWeight: "600", marginVertical: 10 },
  input: {
    borderColor: "#555",
    borderWidth: 1,
    borderRadius: 8,
    color: "#fff",
    padding: 12,
  },
  card: {
    backgroundColor: "#161616",
    borderRadius: 10,
    marginTop: 16,
    padding: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  times: { flexDirection: "row", gap: 12 },
  field: { flex: 1 },
  message: { color: "#fff", marginTop: 16 },
  button: {
    backgroundColor: "#2E8B57",
    borderRadius: 8,
    padding: 16,
    alignItems: "center",
    marginTop: 24,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "700" },
});
