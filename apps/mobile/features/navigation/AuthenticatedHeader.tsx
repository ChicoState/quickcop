import { useRef, useState } from "react";

import { Pressable, StyleSheet, Text, View } from "react-native";

import { confirmLogout } from "../auth/confirmLogout";

export type AuthenticatedNavigation = {
  replace: (route: string) => void;
};

type AuthenticatedHeaderProps = {
  navigation?: AuthenticatedNavigation;
  onLogout?: () => void | Promise<void>;
  onNavigate?: (route: string) => void;
  onMenuOpen?: () => void;
};

const menuItems = [
  { label: "Home", route: "/home" },
  { label: "Watched Items", route: "/watched-items" },
  { label: "Recommended", route: "/recommended" },
  { label: "Popular", route: "/home/popular-products" },
  { label: "Notifications", route: "/notifications" },
  { label: "Quick Checkout", route: "/quick-checkout" },
  { label: "Account", route: "/account" },
  { label: "Settings", route: "/settings" },
];

const comingSoonItems = ["Categories", "Stores"];

export function AuthenticatedHeader({
  navigation,
  onLogout,
  onNavigate,
  onMenuOpen,
}: AuthenticatedHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuTrigger = useRef<View>(null);

  function navigate(route: string) {
    setMenuOpen(false);
    if (onNavigate) {
      onNavigate(route);
    } else {
      navigation?.replace(route);
    }
  }

  function handleLogout() {
    setMenuOpen(false);
    if (onLogout) {
      confirmLogout(onLogout, () => menuTrigger.current);
    }
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.brandGroup}>
          <Pressable
            ref={menuTrigger}
            accessibilityLabel="Open menu"
            accessibilityRole="button"
            accessibilityState={{ expanded: menuOpen }}
            onPress={() => {
              if (!menuOpen) onMenuOpen?.();
              setMenuOpen(!menuOpen);
            }}
            style={styles.iconButton}
          >
            <Text style={styles.iconText}>☰</Text>
          </Pressable>
          <Text style={styles.logo}>QuickCop</Text>
        </View>
      </View>

      {menuOpen && (
        <View accessibilityViewIsModal style={styles.menu}>
          {menuItems.map((item) => (
            <Pressable
              key={item.label}
              accessibilityLabel={item.label}
              accessibilityRole="button"
              onPress={() => navigate(item.route)}
              style={styles.menuButton}
            >
              <Text style={styles.menuItem}>{item.label}</Text>
            </Pressable>
          ))}

          {comingSoonItems.map((item) => (
            <Pressable
              key={item}
              accessibilityLabel={`${item}, Coming Soon`}
              accessibilityRole="button"
              accessibilityState={{ disabled: true }}
              disabled
              style={styles.menuButton}
            >
              <Text style={styles.disabledMenuItem}>
                {item} <Text style={styles.comingSoon}>Coming Soon</Text>
              </Text>
            </Pressable>
          ))}

          <Pressable
            accessibilityLabel="Log out"
            accessibilityRole="button"
            onPress={handleLogout}
            style={styles.menuButton}
          >
            <Text style={styles.logoutMenuItem}>Log out</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginBottom: 20 },
  header: { alignItems: "center", flexDirection: "row" },
  brandGroup: { alignItems: "center", flexDirection: "row" },
  logo: { color: "#fff", fontSize: 24, fontWeight: "700" },
  iconButton: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    marginRight: 8,
    width: 44,
  },
  iconText: { color: "#fff", fontSize: 26 },
  menu: {
    backgroundColor: "#161616",
    borderColor: "#333",
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 10,
    padding: 12,
  },
  menuButton: { borderRadius: 8 },
  menuItem: { color: "#fff", fontSize: 18, paddingVertical: 10 },
  disabledMenuItem: { color: "#666", fontSize: 18, paddingVertical: 10 },
  comingSoon: { color: "#888", fontSize: 14 },
  logoutMenuItem: {
    color: "#ff7777",
    fontSize: 18,
    marginTop: 8,
    paddingVertical: 10,
  },
});
