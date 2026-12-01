import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import {
  AuthenticatedHeader,
  type AuthenticatedNavigation,
} from "../navigation/AuthenticatedHeader";

type SettingsScreenProps = {
  navigation?: AuthenticatedNavigation;
  onAccountInfo: () => void;
  onLogout: () => void | Promise<void>;
  logoutPending?: boolean;
};

export function SettingsScreen({
  navigation,
  onAccountInfo,
  onLogout,
  logoutPending = false,
}: SettingsScreenProps) {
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
              Username, email, phone, and alert delivery.
            </Text>
          </Pressable>
        </View>

        <View style={styles.section}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>
            Session
          </Text>
          <Pressable
            accessibilityLabel="Log out"
            accessibilityRole="button"
            accessibilityState={{ disabled: logoutPending }}
            disabled={logoutPending}
            onPress={onLogout}
            style={[styles.row, logoutPending && styles.disabledRow]}
          >
            <Text style={styles.logoutTitle}>
              {logoutPending ? "Logging out..." : "Log out"}
            </Text>
            <Text style={styles.rowDescription}>Sign out of this device.</Text>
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
