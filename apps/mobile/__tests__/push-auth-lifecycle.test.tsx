import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert, Pressable, Text } from "react-native";
import { AuthProvider, useAuth } from "../features/auth/AuthProvider";
import * as push from "../features/notifications/pushRegistration";
import * as auth from "../features/auth/authService";

jest.mock("../features/notifications/pushRegistration", () => ({
  registerPushDevice: jest.fn(),
  unregisterPushDevice: jest.fn(),
}));
jest.mock("../features/auth/authService", () => ({
  AUTH_REQUEST_TIMEOUT_MS: 10000,
  withTimeout: (value: Promise<unknown>) => value,
  signOut: jest.fn(),
}));
jest.mock("../lib/supabase", () => ({
  supabase: {
    auth: {
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: jest.fn() } },
      }),
      getSession: jest
        .fn()
        .mockResolvedValue({
          data: { session: { access_token: "session-token" } },
          error: null,
        }),
    },
  },
}));

function Controls() {
  const { authState, logout } = useAuth();
  return (
    <>
      <Text>{authState.status}</Text>
      <Pressable accessibilityRole="button" onPress={() => void logout()}>
        <Text>Sign out</Text>
      </Pressable>
    </>
  );
}
describe("push sign-out lifecycle", () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED = "true";
    jest.clearAllMocks();
    (push.registerPushDevice as jest.Mock).mockResolvedValue("registered");
    (auth.signOut as jest.Mock).mockResolvedValue({ ok: true });
  });
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED;
    jest.restoreAllMocks();
  });
  it("revokes the device before signing out", async () => {
    (push.unregisterPushDevice as jest.Mock).mockResolvedValue(true);
    const screen = await render(
      <AuthProvider>
        <Controls />
      </AuthProvider>,
    );
    await screen.findByText("authenticated");
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(auth.signOut).toHaveBeenCalled());
    expect(push.unregisterPushDevice).toHaveBeenCalledWith("session-token");
    expect(
      (push.unregisterPushDevice as jest.Mock).mock.invocationCallOrder[0],
    ).toBeLessThan((auth.signOut as jest.Mock).mock.invocationCallOrder[0]);
  });
  it("keeps the session when device revocation fails", async () => {
    (push.unregisterPushDevice as jest.Mock).mockResolvedValue(false);
    jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const screen = await render(
      <AuthProvider>
        <Controls />
      </AuthProvider>,
    );
    await screen.findByText("authenticated");
    await fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(Alert.alert).toHaveBeenCalled());
    expect(auth.signOut).not.toHaveBeenCalled();
    expect(screen.getByText("authenticated")).toBeTruthy();
  });
});
