import { useTheme, type Theme } from "../settings/ThemeProvider";
import { useEffect, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NotificationAlert } from "../api/notificationClient";
import {
  AuthenticatedHeader,
  type AuthenticatedNavigation,
} from "../navigation/AuthenticatedHeader";

export type PriceAlert = NotificationAlert;

type NotificationsScreenProps = {
  alerts: PriceAlert[];
  onManageDeliveryPreferences: () => void;
  onManageQuietHours?: () => void;
  onManageSavedAlerts?: () => void;
  onToggleAlert: (id: string, enabled: boolean) => Promise<void>;
  navigation?: AuthenticatedNavigation;
  onLogout?: () => void | Promise<void>;
};

export function NotificationsScreen({
  alerts,
  onManageDeliveryPreferences,
  onManageQuietHours,
  onManageSavedAlerts,
  onToggleAlert,
  navigation,
  onLogout,
}: NotificationsScreenProps) {
  const styles = createStyles(useTheme().theme);
  const [priceAlerts, setPriceAlerts] = useState(alerts);
  const [toggleError, setToggleError] = useState("");

  useEffect(() => setPriceAlerts(alerts), [alerts]);

  const restocks = priceAlerts.filter((alert) => alert.kind === "restock");
  const priceDrops = priceAlerts.filter(
    (alert) => alert.kind === "price_change",
  );

  async function setAlertEnabled(id: string, enabled: boolean) {
    const previous = priceAlerts.find((alert) => alert.id === id)?.enabled;
    setToggleError("");
    setPriceAlerts((currentAlerts) =>
      currentAlerts.map((alert) =>
        alert.id === id ? { ...alert, enabled } : alert,
      ),
    );
    try {
      await onToggleAlert(id, enabled);
    } catch {
      if (previous !== undefined) {
        setPriceAlerts((currentAlerts) =>
          currentAlerts.map((alert) =>
            alert.id === id ? { ...alert, enabled: previous } : alert,
          ),
        );
      }
      setToggleError("Unable to update this alert. Try again.");
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <AuthenticatedHeader navigation={navigation} onLogout={onLogout} />
        <Text accessibilityRole="header" style={styles.title}>
          Product alerts
        </Text>
        <Text style={styles.subtitle}>
          Restocks and price drops for products you watch.
        </Text>

        {restocks.length > 0 && (
          <View style={styles.section}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>
              Recent restocks
            </Text>
            {restocks.map((alert) => (
              <View key={alert.id} style={styles.alertCard}>
                <View style={styles.alertContent}>
                  <Text style={styles.productName}>{alert.name}</Text>
                  <Text style={styles.retailer}>{alert.retailer}</Text>
                  <Text style={styles.priceChange}>
                    Back in stock
                    {alert.currentPrice ? ` at ${alert.currentPrice}` : ""}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        )}
        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Recent price drops
          </Text>

          {priceDrops.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No price alerts yet</Text>
              <Text style={styles.emptyText}>
                Price-drop alerts will appear here.
              </Text>
            </View>
          ) : (
            priceDrops.map((alert) => (
              <View key={alert.id} style={styles.alertCard}>
                <View style={styles.alertContent}>
                  <Text style={styles.productName}>{alert.name}</Text>
                  <Text style={styles.retailer}>{alert.retailer}</Text>
                  <Text style={styles.priceChange}>
                    Price dropped from {alert.previousPrice} to{" "}
                    {alert.currentPrice}
                  </Text>
                  <Text style={styles.targetPrice}>
                    Your target: {alert.targetPrice}
                  </Text>
                </View>
                {alert.canToggle !== false ? (
                  <Switch
                    accessibilityLabel={`${alert.name} price alert`}
                    onValueChange={(enabled) =>
                      setAlertEnabled(alert.id, enabled)
                    }
                    thumbColor={alert.enabled ? "#FFFFFF" : "#B8B8B8"}
                    trackColor={{ false: "#4A4A4A", true: "#2E8B57" }}
                    value={alert.enabled}
                  />
                ) : null}
              </View>
            ))
          )}
          {toggleError ? (
            <Text accessibilityLiveRegion="polite" style={styles.errorText}>
              {toggleError}
            </Text>
          ) : null}
        </View>

        <Pressable
          accessibilityLabel="Manage delivery preferences"
          accessibilityRole="button"
          onPress={onManageDeliveryPreferences}
          style={styles.preferencesLink}
        >
          <Text style={styles.preferencesLinkText}>
            Manage delivery preferences
          </Text>
          <Text style={styles.preferencesLinkDescription}>
            Choose how you receive price-change and restock alerts.
          </Text>
        </Pressable>
        {onManageSavedAlerts ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Manage saved alerts"
            onPress={onManageSavedAlerts}
            style={styles.preferencesLink}
          >
            <Text style={styles.preferencesLinkText}>Saved alerts</Text>
            <Text style={styles.preferencesLinkDescription}>
              View and delete your product alerts.
            </Text>
          </Pressable>
        ) : null}
        {onManageQuietHours ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Manage quiet hours"
            onPress={onManageQuietHours}
            style={styles.preferencesLink}
          >
            <Text style={styles.preferencesLinkText}>Quiet hours</Text>
            <Text style={styles.preferencesLinkDescription}>
              Choose quiet hours separately for each channel.
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: theme.background },
    content: { padding: 20, paddingBottom: 40 },
    title: {
      color: theme.text,
      fontSize: 30,
      fontWeight: "700",
      marginBottom: 8,
    },
    subtitle: {
      color: theme.mutedText,
      fontSize: 16,
      lineHeight: 22,
      marginBottom: 32,
    },
    section: { marginBottom: 32 },
    sectionTitle: {
      color: theme.text,
      fontSize: 21,
      fontWeight: "600",
      marginBottom: 14,
    },
    alertCard: {
      alignItems: "center",
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      flexDirection: "row",
      marginBottom: 12,
      padding: 16,
    },
    alertContent: { flex: 1, paddingRight: 12 },
    productName: {
      color: theme.text,
      fontSize: 17,
      fontWeight: "600",
      marginBottom: 4,
    },
    retailer: { color: theme.mutedText, fontSize: 14, marginBottom: 10 },
    priceChange: {
      color: theme.text,
      fontSize: 15,
      lineHeight: 21,
      marginBottom: 4,
    },
    targetPrice: { color: "#79DCA0", fontSize: 14, fontWeight: "600" },
    emptyCard: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: 22,
    },
    emptyTitle: {
      color: theme.text,
      fontSize: 17,
      fontWeight: "600",
      marginBottom: 6,
    },
    emptyText: { color: theme.mutedText, fontSize: 15, lineHeight: 21 },
    errorText: { color: "#FFB4AB", fontSize: 14, marginTop: 12 },
    preferencesLink: {
      backgroundColor: theme.surface,
      borderColor: theme.border,
      borderRadius: 12,
      borderWidth: 1,
      padding: 16,
    },
    preferencesLinkText: {
      color: theme.text,
      fontSize: 16,
      fontWeight: "600",
      marginBottom: 4,
    },
    preferencesLinkDescription: {
      color: theme.mutedText,
      fontSize: 14,
      lineHeight: 20,
    },
  });
