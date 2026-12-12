import { useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { confirmLogout } from "../auth/confirmLogout";

import {
  AuthenticatedHeader,
  type AuthenticatedNavigation,
} from "../navigation/AuthenticatedHeader";

type SettingsScreenProps = {
  navigation?: AuthenticatedNavigation;
  onAccountInfo: () => void;
  onNotifications: () => void;
  onLogout: () => void | Promise<void>;
  logoutPending?: boolean;
};

export function SettingsScreen({
  navigation,
  onAccountInfo,
  onNotifications,
  onLogout,
  logoutPending = false,
}: SettingsScreenProps) {
  const logoutTrigger = useRef<View>(null);
  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <AuthenticatedHeader navigation={navigation} onLogout={onLogout} />

        <Text accessibilityRole="header" style={styles.title}>
          Settings
        </Text>
        <Text style={styles.helper}>Manage your account settings.</Text>

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Account
          </Text>
          <Pressable
            accessibilityLabel="Account info"
            accessibilityRole="button"
            onPress={onAccountInfo}
            style={styles.row}
          >
            <Text style={styles.rowTitle}>Account info</Text>
            <Text style={styles.rowDescription}>
              Username, email, and phone.
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Notifications"
            onPress={onNotifications}
            style={styles.row}
          >
            <Text style={styles.rowTitle}>Notifications</Text>
            <Text style={styles.rowDescription}>
              Choose how you receive restock and price-change alerts.
            </Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Session
          </Text>
          <Pressable
            ref={logoutTrigger}
            accessibilityLabel="Log out"
            accessibilityRole="button"
            accessibilityState={{ disabled: logoutPending }}
            disabled={logoutPending}
            onPress={() => confirmLogout(onLogout, () => logoutTrigger.current)}
            style={[styles.row, logoutPending && styles.disabledRow]}
          >
            <Text style={styles.logoutTitle}>
              {logoutPending ? "Logging out..." : "Log out"}
            </Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#000",
  },
  content: {
    padding: 20,
  },
  title: {
    color: "#fff",
    fontSize: 30,
    fontWeight: "700",
    marginBottom: 8,
  },
  helper: {
    color: "#bdbdbd",
    fontSize: 16,
    marginBottom: 28,
  },
  section: {
    marginBottom: 28,
  },
  sectionTitle: {
    color: "#bdbdbd",
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.6,
    marginBottom: 8,
    textTransform: "uppercase",
  },
  row: {
    borderBottomColor: "#333",
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 64,
    paddingVertical: 12,
  },
  disabledRow: {
    opacity: 0.6,
  },
  rowTitle: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "600",
    marginBottom: 4,
  },
  logoutTitle: {
    color: "#ff7777",
    fontSize: 17,
    fontWeight: "600",
    marginBottom: 4,
  },
  rowDescription: {
    color: "#a8a8a8",
    fontSize: 14,
    lineHeight: 20,
  },
});
