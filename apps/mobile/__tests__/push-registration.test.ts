import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import {
  registerPushDevice,
  unregisterPushDevice,
  subscribeToPushTokenChanges,
} from "../features/notifications/pushRegistration";

jest.mock("expo-crypto", () => ({
  randomUUID: () => "11111111-1111-4111-8111-111111111111",
}));
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { eas: { projectId: "project" } } } },
}));
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
}));
jest.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
  addPushTokenListener: jest.fn(),
}));
jest.mock("../lib/apiConfig", () => ({
  readApiUrl: () => "https://api.example.test",
}));

describe("push registration", () => {
  beforeAll(() => {
    Object.defineProperty(Platform, "OS", {
      value: "android",
      configurable: true,
    });
  });
  beforeEach(() => {
    jest.clearAllMocks();
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(null);
    (SecureStore.setItemAsync as jest.Mock).mockResolvedValue(undefined);
    (Notifications.setNotificationChannelAsync as jest.Mock).mockResolvedValue(
      undefined,
    );
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "granted",
    });
    (Notifications.getExpoPushTokenAsync as jest.Mock).mockResolvedValue({
      data: "ExpoPushToken[test]",
    });
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
  });

  it("registers an authorized device with the project token and saves its ID", async () => {
    expect(await registerPushDevice("session", false)).toBe("registered");
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: "project",
    });
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      expect.any(String),
      "11111111-1111-4111-8111-111111111111",
    );
    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.example.test/product-alerts/push-devices/11111111-1111-4111-8111-111111111111",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ token: "ExpoPushToken[test]" }),
        headers: expect.objectContaining({ Authorization: "Bearer session" }),
      }),
    );
  });

  it("does not request permission or register when permission is denied during silent refresh", async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "denied",
    });
    expect(await registerPushDevice("session", false)).toBe(
      "permission_denied",
    );
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("requests permission only when the user initiates registration", async () => {
    (Notifications.getPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "undetermined",
    });
    (Notifications.requestPermissionsAsync as jest.Mock).mockResolvedValue({
      status: "denied",
    });
    expect(await registerPushDevice("session", true)).toBe("permission_denied");
    expect(Notifications.requestPermissionsAsync).toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("returns a safe failure when token retrieval or registration fails", async () => {
    (Notifications.getExpoPushTokenAsync as jest.Mock).mockRejectedValue(
      new Error("private token"),
    );
    expect(await registerPushDevice("session", true)).toBe("error");
  });

  it("allows sign-out on platforms that cannot register an Android push device", async () => {
    Object.defineProperty(Platform, "OS", { value: "web", configurable: true });
    try {
      expect(await unregisterPushDevice("session")).toBe(true);
      expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
      expect(global.fetch).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(Platform, "OS", {
        value: "android",
        configurable: true,
      });
    }
  });

  it("removes only an existing device association without creating one", async () => {
    (SecureStore.getItemAsync as jest.Mock).mockResolvedValue(
      "11111111-1111-4111-8111-111111111111",
    );
    expect(await unregisterPushDevice("session")).toBe(true);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.example.test/product-alerts/push-devices/11111111-1111-4111-8111-111111111111",
      expect.objectContaining({
        method: "DELETE",
        headers: expect.objectContaining({ Authorization: "Bearer session" }),
      }),
    );
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it("does not register after logout begins while token acquisition is pending", async () => {
    let release: (value: { data: string }) => void = () => undefined;
    (Notifications.getExpoPushTokenAsync as jest.Mock).mockReturnValue(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    const registration = registerPushDevice("session", false);
    await Promise.resolve();
    await Promise.resolve();
    expect(await unregisterPushDevice("session")).toBe(true);
    release({ data: "ExpoPushToken[test]" });
    expect(await registration).toBe("error");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("uses the native token from refresh events without requesting another native token", async () => {
    const remove = jest.fn();
    let listener: (token: { type: "android"; data: string }) => void = () =>
      undefined;
    (Notifications.addPushTokenListener as jest.Mock).mockImplementation(
      (callback) => {
        listener = callback;
        return { remove };
      },
    );
    const unsubscribe = subscribeToPushTokenChanges("session");
    listener({ type: "android", data: "native-token" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({
      projectId: "project",
      devicePushToken: { type: "android", data: "native-token" },
    });
    unsubscribe();
    expect(remove).toHaveBeenCalled();
  });
});
