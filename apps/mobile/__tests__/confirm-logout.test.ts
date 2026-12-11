import { act, waitFor } from "@testing-library/react-native";
import { Alert, Platform } from "react-native";

import { confirmLogout } from "../features/auth/confirmLogout";

it("keeps the prompt closed until the confirmed sign-out finishes", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  let finish!: () => void;
  const operation = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const logout = jest.fn(() => operation);
  try {
    confirmLogout(logout, () => null);
    alert.mock.lastCall?.[2]
      ?.find(({ text }) => text === "Log out")
      ?.onPress?.();
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    confirmLogout(logout, () => null);
    expect(alert).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    confirmLogout(logout, () => null);
    expect(alert).toHaveBeenCalledTimes(2);
    alert.mock.lastCall?.[3]?.onDismiss?.();
  } finally {
    alert.mockRestore();
  }
});

it("uses the standard browser prompt and signs out only on acceptance", async () => {
  const platform = jest.replaceProperty(Platform, "OS", "web");
  const previousConfirm = window.confirm;
  const browserConfirm = jest
    .fn()
    .mockReturnValueOnce(false)
    .mockReturnValueOnce(true);
  const logout = jest.fn();
  window.confirm = browserConfirm;
  try {
    confirmLogout(logout, () => null);
    expect(logout).not.toHaveBeenCalled();
    confirmLogout(logout, () => null);
    await waitFor(() => expect(logout).toHaveBeenCalledTimes(1));
    expect(browserConfirm).toHaveBeenCalledTimes(2);
  } finally {
    window.confirm = previousConfirm;
    platform.restore();
  }
});
