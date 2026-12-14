import { useRef, useState, type ReactNode } from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ProfileField } from "./ProfileField";
import { normalizeNotificationPreferences } from "./types";
import type {
  AccountInfo,
  AccountProfileChanges,
  AlertType,
  DeliveryChannel,
  NotificationPreferences,
} from "./types";
import { accountStyles } from "./styles";
import { useTheme } from "../settings/ThemeProvider";

type AccountInfoScreenProps = {
  account: AccountInfo;
  header?: ReactNode;
  onSave: (profile: AccountProfileChanges) => Promise<void>;
  onSavePreference: (
    alertType: AlertType,
    channel: DeliveryChannel,
    enabled: boolean,
  ) => Promise<void>;
  openAlertPreferences?: boolean;
};

const alertRows: Array<{ key: AlertType; label: string }> = [
  { key: "restock", label: "Restock alerts" },
  { key: "priceChange", label: "Price-change alerts" },
];

function isValidEmail(value: string) {
  return /^\S+@\S+\.\S+$/.test(value);
}

function preferenceLabel(alertType: AlertType, channel: DeliveryChannel) {
  const alertLabel = alertType === "restock" ? "Restock" : "Price-change";
  const channelLabel = channel === "push" ? "push" : "email";
  return `${alertLabel} ${channelLabel} alerts`;
}

export function AccountInfoScreen({
  account,
  header,
  onSave,
  onSavePreference,
  openAlertPreferences,
}: AccountInfoScreenProps) {
  const { theme } = useTheme();
  const [preferences, setPreferences] = useState<NotificationPreferences>(() =>
    normalizeNotificationPreferences(account.notificationPreferences),
  );
  const confirmedPreferences = useRef(preferences);
  const latestPreferenceSaves = useRef(new Map<string, symbol>());
  const [preferenceStatus, setPreferenceStatus] = useState<
    Record<string, "saving" | "failed" | undefined>
  >({});
  const [deviceSettingsError, setDeviceSettingsError] = useState(false);
  const scrollView = useRef<ScrollView>(null);
  const didScrollToAlerts = useRef(false);

  function scrollToAlerts({ nativeEvent }: LayoutChangeEvent) {
    if (!openAlertPreferences || didScrollToAlerts.current) return;
    didScrollToAlerts.current = true;
    const { y } = nativeEvent.layout;
    requestAnimationFrame(() =>
      scrollView.current?.scrollTo({ y, animated: false }),
    );
  }

  async function updatePreference(
    alertType: AlertType,
    channel: DeliveryChannel,
    value: boolean,
  ) {
    function update(current: NotificationPreferences, enabled: boolean) {
      return {
        ...current,
        [alertType]: { ...current[alertType], [channel]: enabled },
      };
    }

    const label = preferenceLabel(alertType, channel);
    const save = Symbol(label);
    latestPreferenceSaves.current.set(label, save);
    setPreferences((current) => update(current, value));
    setPreferenceStatus((current) => ({ ...current, [label]: "saving" }));

    let failed = false;
    try {
      await onSavePreference(alertType, channel, value);
      confirmedPreferences.current = update(
        confirmedPreferences.current,
        value,
      );
    } catch {
      failed = true;
    }

    if (latestPreferenceSaves.current.get(label) !== save) return;
    latestPreferenceSaves.current.delete(label);
    if (failed) {
      const confirmed = confirmedPreferences.current[alertType][channel];
      setPreferences((current) => update(current, confirmed));
    }
    setPreferenceStatus((current) => ({
      ...current,
      [label]: failed ? "failed" : undefined,
    }));
  }

  return (
    <SafeAreaView
      style={[accountStyles.screen, { backgroundColor: theme.background }]}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={[accountStyles.screen, { backgroundColor: theme.background }]}
      >
        <ScrollView
          ref={scrollView}
          contentContainerStyle={accountStyles.content}
          keyboardShouldPersistTaps="handled"
        >
          {header}
          <Text
            accessibilityRole="header"
            style={[accountStyles.title, { color: theme.text }]}
          >
            Account info
          </Text>
          <Text style={[accountStyles.subtitle, { color: theme.mutedText }]}>
            Update your details and choose how you receive alerts.
          </Text>

          <Text
            accessibilityRole="header"
            style={[accountStyles.sectionTitle, { color: theme.text }]}
          >
            Profile
          </Text>
          <Text style={[accountStyles.helper, { color: theme.mutedText }]}>
            Profile edits save when you leave a field.
          </Text>
          <ProfileField
            autoCapitalize="none"
            autoCorrect={false}
            label="Username"
            initialValue={account.username}
            normalize={(value) => value.trim().toLowerCase()}
            validate={(value) => {
              if (!value) return "Enter a username.";
              if (!/^[a-z0-9_]{3,30}$/.test(value))
                return "Use 3–30 letters, numbers, or underscores.";
            }}
            onSave={(username) => onSave({ username })}
          />
          <ProfileField
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            label="Email"
            initialValue={account.email}
            normalize={(value) => value.trim().toLowerCase()}
            validate={(value) =>
              isValidEmail(value) ? undefined : "Enter a valid email address."
            }
            successMessage="Saved. Check your email to confirm the new address."
            onSave={(email) => onSave({ email })}
          />
          {account.pendingEmail ? (
            <Text style={[accountStyles.helper, { color: theme.mutedText }]}>
              Confirm {account.pendingEmail} to use it for email alerts. Until
              then, alerts go to {account.verifiedEmail}.
            </Text>
          ) : null}
          <ProfileField
            autoComplete="tel"
            keyboardType="phone-pad"
            label="Phone number (optional)"
            initialValue={account.phone ?? ""}
            validate={(value) =>
              value && !/^\+?\d{7,15}$/.test(value)
                ? "Enter a valid phone number or leave it blank."
                : undefined
            }
            onSave={(phone) => onSave({ phone: phone || null })}
          />

          <Text
            accessibilityRole="header"
            onLayout={scrollToAlerts}
            style={[accountStyles.sectionTitle, { color: theme.text }]}
          >
            Alert preferences
          </Text>
          <Text style={[accountStyles.helper, { color: theme.mutedText }]}>
            Monitoring continues even when every alert is off.
          </Text>
          {alertRows.map(({ key, label }) => (
            <View key={key} style={accountStyles.alertRow}>
              <Text style={[accountStyles.alertLabel, { color: theme.text }]}>
                {label}
              </Text>
              <Toggle
                alertType={key}
                channel="push"
                onValueChange={updatePreference}
                preferences={preferences}
              />
              <Toggle
                alertType={key}
                channel="email"
                onValueChange={updatePreference}
                preferences={preferences}
              />
            </View>
          ))}
          {Object.values(preferenceStatus).includes("saving") ? (
            <Text
              accessibilityLiveRegion="polite"
              style={[accountStyles.helper, { color: theme.mutedText }]}
            >
              Saving alert preferences…
            </Text>
          ) : null}
          {Object.entries(preferenceStatus).map(([label, status]) =>
            status === "failed" ? (
              <Text
                key={label}
                accessibilityRole="alert"
                accessibilityLiveRegion="polite"
                style={[accountStyles.validation, { color: theme.text }]}
              >
                {`Couldn’t save ${label}. Try again.`}
              </Text>
            ) : null,
          )}
          {account.pushAvailability === "unavailable" ? (
            <View style={accountStyles.availabilityNotice}>
              <Text style={[accountStyles.helper, { color: theme.mutedText }]}>
                Push notifications are unavailable on this device.
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  void Linking.openSettings().catch(() => {
                    setDeviceSettingsError(true);
                  })
                }
                style={accountStyles.settingsLink}
              >
                <Text style={[accountStyles.linkText, { color: theme.text }]}>
                  Open notification settings
                </Text>
              </Pressable>
              {deviceSettingsError ? (
                <Text
                  accessibilityLiveRegion="polite"
                  style={[accountStyles.helper, { color: theme.mutedText }]}
                >
                  Open your device settings to enable notifications.
                </Text>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type ToggleProps = {
  alertType: AlertType;
  channel: DeliveryChannel;
  onValueChange: (
    alertType: AlertType,
    channel: DeliveryChannel,
    value: boolean,
  ) => void;
  preferences: NotificationPreferences;
};

function Toggle({
  alertType,
  channel,
  onValueChange,
  preferences,
}: ToggleProps) {
  const { theme } = useTheme();
  const label = preferenceLabel(alertType, channel);

  return (
    <View style={accountStyles.toggleGroup}>
      <Text style={[accountStyles.toggleLabel, { color: theme.mutedText }]}>
        {channel === "push" ? "Push" : "Email"}
      </Text>
      <Switch
        accessibilityLabel={label}
        onValueChange={(value) => onValueChange(alertType, channel, value)}
        value={preferences[alertType]?.[channel] ?? false}
      />
    </View>
  );
}
