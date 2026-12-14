import { render, waitFor } from "@testing-library/react-native";
import RootLayout from "../app/_layout";
import * as Notifications from "expo-notifications";

const mockPush = jest.fn();
let mockAuthenticated = true;
const mockResponse: object | null = { actionIdentifier: "default" };

jest.mock("expo-router", () => ({
  Stack: () => null,
  useRouter: () => ({ push: mockPush, replace: jest.fn() }),
  useSegments: () => ["(protected)"],
}));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  useLastNotificationResponse: () => mockResponse,
  clearLastNotificationResponse: jest.fn(),
}));
jest.mock("../features/auth/AuthProvider", () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => children,
  useAuth: () => ({
    authState: {
      status: mockAuthenticated ? "authenticated" : "unauthenticated",
      ...(mockAuthenticated
        ? { session: { user: { id: "test-user" }, access_token: "test-token" } }
        : {}),
    },
    logoutState: "idle",
    retrySessionRestore: jest.fn(),
  }),
}));
jest.mock("../lib/supabase", () => ({ supabaseConfigError: null }));

it("opens notifications after an authenticated user taps a push", async () => {
  await render(<RootLayout />);
  await waitFor(() =>
    expect(mockPush).toHaveBeenCalledWith("/(protected)/notifications"),
  );
  expect(Notifications.clearLastNotificationResponse).toHaveBeenCalled();
});

it("does not open protected notifications while signed out", async () => {
  mockPush.mockClear();
  mockAuthenticated = false;
  await render(<RootLayout />);
  expect(mockPush).not.toHaveBeenCalled();
});
