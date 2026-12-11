import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";

import { AuthenticatedHeader } from "../features/navigation/AuthenticatedHeader";

describe("AuthenticatedHeader", () => {
  it("navigates to every enabled menu route and disables unfinished routes", async () => {
    const replace = jest.fn();
    const screen = await render(
      <AuthenticatedHeader
        navigation={{ replace }}
        onLogout={() => replace("/")}
      />,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Open menu" }));

    for (const route of [
      ["Home", "/home"],
      ["Watched Items", "/watched-items"],
      ["Recommended", "/recommended"],
      ["Popular", "/home/popular-products"],
      ["Notifications", "/notifications"],
      ["Quick Checkout", "/quick-checkout"],
      ["Settings", "/settings"],
    ]) {
      await fireEvent.press(screen.getByRole("button", { name: route[0] }));
      expect(replace).toHaveBeenLastCalledWith(route[1]);
      await fireEvent.press(screen.getByRole("button", { name: "Open menu" }));
    }

    expect(
      screen.getByRole("button", { name: "Categories, Coming Soon" }).props
        .accessibilityState.disabled,
    ).toBe(true);
    expect(
      screen.getByRole("button", { name: "Stores, Coming Soon" }).props
        .accessibilityState.disabled,
    ).toBe(true);
  });

  it("signs out and navigates to login", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const replace = jest.fn();
    const screen = await render(
      <AuthenticatedHeader
        navigation={{ replace }}
        onLogout={() => replace("/")}
      />,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Open menu" }));
    await fireEvent.press(screen.getByRole("button", { name: "Log out" }));

    expect(replace).not.toHaveBeenCalled();
    alert.mock.lastCall?.[2]
      ?.find(({ text }) => text === "Cancel")
      ?.onPress?.();
    expect(replace).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole("button", { name: "Open menu" }));
    await fireEvent.press(screen.getByRole("button", { name: "Log out" }));
    alert.mock.lastCall?.[2]
      ?.find(({ text }) => text === "Log out")
      ?.onPress?.();
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(replace).toHaveBeenCalledWith("/");
    alert.mockRestore();
  });
});
