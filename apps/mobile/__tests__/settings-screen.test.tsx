import { ThemeProvider } from "../features/settings/ThemeProvider";
import {
  getSettingsPreferences,
  resetSettingsPreferencesForTests,
} from "../features/settings/settingsPreferences";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";
import { Alert } from "react-native";

import { SettingsScreen } from "../features/settings/SettingsScreen";

describe("SettingsScreen", () => {
  afterEach(resetSettingsPreferencesForTests);
  it("renders the account and session actions", async () => {
    const screen = await render(
      <SettingsScreen
        onAccountInfo={jest.fn<() => void>()}
        onNotifications={jest.fn<() => void>()}
        onLogout={jest.fn<() => void>()}
      />,
    );

    expect(screen.getByRole("header", { name: "Settings" })).toBeTruthy();
    expect(screen.getByText("Manage your account settings.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Account info" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log out" })).toBeTruthy();
  });

  it("invokes Account Info without owning account state", async () => {
    const onAccountInfo = jest.fn<() => void>();
    const onNotifications = jest.fn<() => void>();
    const screen = await render(
      <SettingsScreen
        onAccountInfo={onAccountInfo}
        onNotifications={onNotifications}
        onLogout={jest.fn<() => void>()}
      />,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Account info" }));

    expect(onAccountInfo).toHaveBeenCalledTimes(1);
    expect(onNotifications).not.toHaveBeenCalled();
    await fireEvent.press(
      screen.getByRole("button", { name: "Notifications" }),
    );
    expect(onNotifications).toHaveBeenCalledTimes(1);
    expect(onAccountInfo).toHaveBeenCalledTimes(1);
  });

  it("waits for confirmation and ignores duplicate prompts", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const onLogout = jest.fn<() => void>();
    const screen = await render(
      <SettingsScreen
        onAccountInfo={jest.fn()}
        onNotifications={jest.fn()}
        onLogout={onLogout}
      />,
    );
    const button = screen.getByRole("button", { name: "Log out" });

    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(onLogout).not.toHaveBeenCalled();

    alert.mock.lastCall?.[3]?.onDismiss?.();
    expect(onLogout).not.toHaveBeenCalled();
    await fireEvent.press(button);
    alert.mock.lastCall?.[2]
      ?.find(({ text }) => text === "Log out")
      ?.onPress?.();
    await waitFor(() => expect(onLogout).toHaveBeenCalledTimes(1));
    alert.mockRestore();
  });

  it("disables logout while the shared logout action is pending", async () => {
    const onLogout = jest.fn<() => void>();
    const screen = await render(
      <SettingsScreen
        logoutPending
        onAccountInfo={jest.fn<() => void>()}
        onNotifications={jest.fn<() => void>()}
        onLogout={onLogout}
      />,
    );

    const logoutButton = screen.getByRole("button", { name: "Log out" });
    expect(logoutButton.props.accessibilityState.disabled).toBe(true);

    await fireEvent.press(logoutButton);

    expect(onLogout).not.toHaveBeenCalled();
  });
  it("persists appearance and shopping preferences and validates the price", async () => {
    const view = await render(
      <ThemeProvider>
        <SettingsScreen />
      </ThemeProvider>,
    );
    await fireEvent.press(view.getByRole("radio", { name: "Light Mode" }));
    await fireEvent(
      view.getByRole("switch", { name: "Auto-fill Checkout" }),
      "valueChange",
      true,
    );
    const price = view.getByLabelText("Default maximum purchase price");
    const save = view.getByRole("button", {
      name: "Save shopping preferences",
    });
    await fireEvent.changeText(price, "-5");
    await fireEvent.press(save);
    expect(
      view.getByText("Enter a valid maximum purchase price."),
    ).toBeTruthy();
    await fireEvent.changeText(price, "125");
    await fireEvent.press(save);
    expect(getSettingsPreferences()).toMatchObject({
      theme: "light",
      autoFillCheckout: true,
      maximumPurchasePrice: "125",
    });
  });
});
