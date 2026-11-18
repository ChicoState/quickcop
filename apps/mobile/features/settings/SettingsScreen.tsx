import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  getSettingsPreferences,
  loadSettingsPreferences,
  setSettingsPreferences,
  validateMaximumPurchasePrice,
  type SettingsPreferences,
} from "./settingsPreferences";
import { useTheme } from "./ThemeProvider";
import {
  AuthenticatedHeader,
  type AuthenticatedNavigation,
} from "../navigation/AuthenticatedHeader";

type SettingsScreenProps = {
  navigation?: AuthenticatedNavigation;
  onLogout?: () => void | Promise<void>;
};

export function SettingsScreen({ navigation, onLogout }: SettingsScreenProps) {
  const {
    preference: themePreference,
    setPreference: setThemePreference,
    theme,
  } = useTheme();
  const [settings, setSettings] = useState<SettingsPreferences>(
    getSettingsPreferences(),
  );
  const [message, setMessage] = useState("");

  useEffect(() => {
    void loadSettingsPreferences().then(setSettings);
  }, []);

  function updateSettings(next: Partial<SettingsPreferences>) {
    const updated = { ...settings, ...next };
    setSettings(updated);
    setSettingsPreferences(updated);
    setMessage("Saved on this device.");
  }

  function updateMaximumPrice(value: string) {
    setSettings((current) => ({ ...current, maximumPurchasePrice: value }));
    setMessage("");
  }

  function saveMaximumPrice() {
    const error = validateMaximumPurchasePrice(settings.maximumPurchasePrice);
    if (error) {
      setMessage(error);
      return;
    }
    updateSettings({
      maximumPurchasePrice: settings.maximumPurchasePrice.trim(),
    });
  }

  function selectTheme(next: "dark" | "light") {
    setThemePreference(next);
    setSettings((current) => ({ ...current, theme: next }));
    setMessage("Saved on this device.");
  }

  return (
    <SafeAreaView
      style={[styles.screen, { backgroundColor: theme.background }]}
    >
      <ScrollView contentContainerStyle={styles.content}>
        <AuthenticatedHeader navigation={navigation} onLogout={onLogout} />
        <Text
          accessibilityRole="header"
          style={[styles.title, { color: theme.text }]}
        >
          Settings
        </Text>
        <Text style={[styles.subtitle, { color: theme.mutedText }]}>
          Customize QuickCop on this device.
        </Text>

        <Section title="Appearance" theme={theme}>
          <OptionRow
            label="Dark Mode"
            selected={themePreference === "dark"}
            onPress={() => selectTheme("dark")}
            theme={theme}
          />
          <OptionRow
            label="Light Mode"
            selected={themePreference === "light"}
            onPress={() => selectTheme("light")}
            theme={theme}
          />
        </Section>

        <Section title="Notifications" theme={theme}>
          <ToggleRow
            label="Price Drop Alerts"
            description="Saved preference; notifications are not active yet."
            value={settings.priceDropAlerts}
            onValueChange={(value) =>
              updateSettings({ priceDropAlerts: value })
            }
            theme={theme}
          />
          <ToggleRow
            label="Restock Alerts"
            description="Saved preference; notifications are not active yet."
            value={settings.restockAlerts}
            onValueChange={(value) => updateSettings({ restockAlerts: value })}
            theme={theme}
          />
        </Section>

        <Section title="Shopping Preferences" theme={theme}>
          <ToggleRow
            label="Auto-fill Checkout"
            description="Use saved placeholder information in checkout."
            value={settings.autoFillCheckout}
            onValueChange={(value) =>
              updateSettings({ autoFillCheckout: value })
            }
            theme={theme}
          />
          <Text style={[styles.label, { color: theme.text }]}>
            Default Maximum Purchase Price
          </Text>
          <TextInput
            accessibilityLabel="Default maximum purchase price"
            inputMode="decimal"
            keyboardType="decimal-pad"
            onChangeText={updateMaximumPrice}
            onBlur={saveMaximumPrice}
            placeholder="e.g. 100.00"
            placeholderTextColor={theme.mutedText}
            style={[
              styles.input,
              { borderBottomColor: theme.border, color: theme.text },
            ]}
            value={settings.maximumPurchasePrice}
          />
          <Pressable
            accessibilityRole="button"
            onPress={saveMaximumPrice}
            style={[styles.saveButton, { backgroundColor: theme.text }]}
          >
            <Text style={[styles.saveButtonText, { color: theme.background }]}>
              Save shopping preferences
            </Text>
          </Pressable>
        </Section>

        <Section title="Account Settings" theme={theme}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Account Information"
            onPress={() =>
              navigation?.push?.("/account") ?? navigation?.replace("/account")
            }
            style={[styles.accountButton, { borderColor: theme.border }]}
          >
            <Text style={[styles.accountButtonText, { color: theme.text }]}>
              Account Information
            </Text>
          </Pressable>
        </Section>

        {message ? (
          <Text
            accessibilityLiveRegion="polite"
            style={[styles.message, { color: theme.mutedText }]}
          >
            {message}
          </Text>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Section({
  title,
  theme,
  children,
}: {
  title: string;
  theme: {
    text: string;
    mutedText: string;
    surface: string;
    border: string;
    icon: string;
  };
  children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text
        accessibilityRole="header"
        style={[styles.sectionTitle, { color: theme.text }]}
      >
        {title}
      </Text>
      <View
        style={[
          styles.card,
          { backgroundColor: theme.surface, borderColor: theme.border },
        ]}
      >
        {children}
      </View>
    </View>
  );
}

function ToggleRow({
  label,
  description,
  value,
  onValueChange,
  theme,
}: {
  label: string;
  description: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  theme: { text: string; mutedText: string };
}) {
  return (
    <View style={styles.row}>
      <View style={styles.copy}>
        <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
        <Text style={[styles.description, { color: theme.mutedText }]}>
          {description}
        </Text>
      </View>
      <Switch
        accessibilityLabel={label}
        onValueChange={onValueChange}
        value={value}
      />
    </View>
  );
}

function OptionRow({
  label,
  selected,
  onPress,
  theme,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  theme: { text: string; mutedText: string; border: string };
}) {
  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={styles.optionRow}
    >
      <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
      <Text
        style={[
          styles.radio,
          { color: selected ? "#2E8B57" : theme.mutedText },
        ]}
      >
        {selected ? "●" : "○"}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 20, paddingBottom: 48 },
  title: { fontSize: 30, fontWeight: "700", marginBottom: 8 },
  subtitle: { fontSize: 16, lineHeight: 22, marginBottom: 28 },
  section: { marginBottom: 24 },
  sectionTitle: { fontSize: 21, fontWeight: "600", marginBottom: 12 },
  card: { borderRadius: 12, borderWidth: 1, padding: 16 },
  row: { alignItems: "center", flexDirection: "row", minHeight: 58 },
  copy: { flex: 1, paddingRight: 12 },
  rowLabel: { fontSize: 16, fontWeight: "600" },
  description: { fontSize: 13, lineHeight: 18, marginTop: 3 },
  optionRow: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    minHeight: 48,
  },
  radio: { fontSize: 22 },
  label: { fontSize: 14, fontWeight: "600", marginTop: 14 },
  input: {
    borderBottomWidth: 1,
    fontSize: 16,
    minHeight: 46,
    paddingHorizontal: 0,
  },
  saveButton: {
    alignItems: "center",
    borderRadius: 4,
    marginTop: 16,
    padding: 13,
  },
  saveButtonText: { fontSize: 14, fontWeight: "700" },
  accountButton: { borderRadius: 4, borderWidth: 1, padding: 14 },
  accountButtonText: { fontSize: 15, fontWeight: "600", textAlign: "center" },
  message: { fontSize: 14, marginTop: 4 },
});
