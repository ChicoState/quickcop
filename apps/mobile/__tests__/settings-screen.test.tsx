import { fireEvent, render } from "@testing-library/react-native";
import { describe, expect, it, jest } from "@jest/globals";

import { SettingsScreen } from "../features/settings/SettingsScreen";

describe("SettingsScreen", () => {
  it("renders the account and session actions", async () => {
    const screen = await render(
      <SettingsScreen
        onAccountInfo={jest.fn<() => void>()}
        onLogout={jest.fn<() => void>()}
      />,
    );

    expect(screen.getByRole("header", { name: "Settings" })).toBeTruthy();
    expect(screen.getByText("Manage your account settings.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Account info" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Log out" })).toBeTruthy();
  });

  it("invokes Account Info without owning account state", async () => {
    const onAccountInfo = jest.fn<() => void>();
    const screen = await render(
      <SettingsScreen
        onAccountInfo={onAccountInfo}
        onLogout={jest.fn<() => void>()}
      />,
    );

    fireEvent.press(screen.getByRole("button", { name: "Account info" }));

    expect(onAccountInfo).toHaveBeenCalledTimes(1);
  });

  it("disables logout while the shared logout action is pending", async () => {
    const onLogout = jest.fn<() => void>();
    const screen = await render(
      <SettingsScreen
        logoutPending
        onAccountInfo={jest.fn<() => void>()}
        onLogout={onLogout}
      />,
    );

    const logoutButton = screen.getByRole("button", { name: "Log out" });
    expect(logoutButton.props.accessibilityState.disabled).toBe(true);

    fireEvent.press(logoutButton);

    expect(onLogout).not.toHaveBeenCalled();
  });
});
