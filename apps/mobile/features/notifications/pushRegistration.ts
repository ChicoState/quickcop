import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { readApiUrl } from "../../lib/apiConfig";

const DEVICE_ID_KEY = "quickcop.push.deviceId";
let deviceIdRequest: Promise<string> | null = null;
let registrationEpoch = 0;

async function getDeviceId(): Promise<string> {
  if (!deviceIdRequest) {
    deviceIdRequest = (async () => {
      const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
      if (existing) return existing;
      const created = Crypto.randomUUID();
      await SecureStore.setItemAsync(DEVICE_ID_KEY, created);
      return created;
    })().finally(() => {
      deviceIdRequest = null;
    });
  }
  return deviceIdRequest;
}

/** Explicit requests can prompt; silent refreshes never prompt for permission. */
export async function registerPushDevice(
  accessToken: string,
  allowPermissionPrompt: boolean,
  devicePushToken?: Notifications.DevicePushToken,
): Promise<"registered" | "permission_denied" | "error"> {
  if (Platform.OS !== "android" || !accessToken) return "error";
  const epoch = registrationEpoch;
  try {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Product alerts",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
    let permission = await Notifications.getPermissionsAsync();
    if (
      permission.status !== "granted" &&
      allowPermissionPrompt &&
      permission.canAskAgain !== false
    )
      permission = await Notifications.requestPermissionsAsync();
    if (permission.status !== "granted") return "permission_denied";
    const projectId: unknown =
      Constants.expoConfig?.extra?.eas?.projectId ??
      Constants.easConfig?.projectId;
    if (typeof projectId !== "string" || !projectId) return "error";
    const token = (
      await Notifications.getExpoPushTokenAsync({
        projectId,
        ...(devicePushToken ? { devicePushToken } : {}),
      })
    ).data;
    const deviceId = await getDeviceId();
    if (epoch !== registrationEpoch) return "error";
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(
        `${readApiUrl()}/product-alerts/push-devices/${encodeURIComponent(deviceId)}`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ token }),
          signal: controller.signal,
        },
      );
      return response.ok ? "registered" : "error";
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return "error";
  }
}

/** Refresh events supply the native token; do not fetch it again in the listener. */
export function subscribeToPushTokenChanges(accessToken: string): () => void {
  if (Platform.OS !== "android") return () => undefined;
  const subscription = Notifications.addPushTokenListener((token) => {
    void registerPushDevice(accessToken, false, token);
  });
  return () => subscription.remove();
}

/** Best effort; the caller must not treat a failed removal as a successful revoke. */
export async function unregisterPushDevice(
  accessToken: string,
): Promise<boolean> {
  registrationEpoch++;
  if (Platform.OS !== "android") return true;
  if (!accessToken) return false;
  try {
    const deviceId = await SecureStore.getItemAsync(DEVICE_ID_KEY);
    if (!deviceId) return true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch(
        `${readApiUrl()}/product-alerts/push-devices/${encodeURIComponent(deviceId)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${accessToken}` },
          signal: controller.signal,
        },
      );
      return response.ok;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return false;
  }
}
