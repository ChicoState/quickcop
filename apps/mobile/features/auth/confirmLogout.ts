import { AccessibilityInfo, Alert, Platform, type View } from "react-native";

let confirmationInProgress = false;

export function confirmLogout(
  onLogout: () => void | Promise<void>,
  getFocusTarget: () => View | null,
) {
  if (confirmationInProgress) return;
  confirmationInProgress = true;
  let answered = false;

  const release = () => {
    confirmationInProgress = false;
  };

  function cancel() {
    if (answered) return;
    answered = true;
    release();
    requestAnimationFrame(() => {
      const target = getFocusTarget();
      if (!target) return;
      if (Platform.OS === "web") target.focus();
      else AccessibilityInfo.sendAccessibilityEvent(target, "focus");
    });
  }

  function confirm() {
    if (answered) return;
    answered = true;
    void Promise.resolve().then(onLogout).then(release, release);
  }

  const title = "Log out?";
  const message = "You’ll need to sign in again to use QuickCop.";

  if (Platform.OS === "web") {
    if (window.confirm(`${title}\n\n${message}`)) confirm();
    else cancel();
    return;
  }

  Alert.alert(
    title,
    message,
    [
      { text: "Cancel", style: "cancel", onPress: cancel },
      { text: "Log out", style: "destructive", onPress: confirm },
    ],
    { cancelable: true, onDismiss: cancel },
  );
}
