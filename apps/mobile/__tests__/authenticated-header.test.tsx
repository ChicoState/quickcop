import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useEffect } from "react";

import { AuthenticatedHeader } from "../features/navigation/AuthenticatedHeader";
import { addCartItem, resetCartForTests } from "../features/cart/cartStore";
import { ThemeProvider, useTheme } from "../features/settings/ThemeProvider";

function LightThemeHeader() {
  const { setPreference } = useTheme();

  useEffect(() => setPreference("light"), [setPreference]);

  return <AuthenticatedHeader navigation={{ replace: jest.fn() }} />;
}

describe("AuthenticatedHeader", () => {
  afterEach(() => resetCartForTests());

  it("shows the cart item count and opens the cart", async () => {
    addCartItem({
      id: "cart-item",
      name: "Cart item",
      retailer: "Store",
      price: 10,
    });
    const push = jest.fn();
    const replace = jest.fn();
    const screen = await render(
      <AuthenticatedHeader navigation={{ replace, push }} />,
    );

    expect(screen.getByLabelText("Shopping cart, 1 items")).toBeTruthy();
    expect(screen.getByText("🛒︎").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: "#FFFFFF" })]),
    );
    await fireEvent.press(screen.getByLabelText("Shopping cart, 1 items"));

    expect(push).toHaveBeenCalledWith("/cart");
    expect(replace).not.toHaveBeenCalled();
  });

  it("uses the black cart icon in light mode", async () => {
    const screen = await render(
      <ThemeProvider>
        <LightThemeHeader />
      </ThemeProvider>,
    );

    expect(screen.getByText("🛒︎").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: "#000000" })]),
    );
  });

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
      ["Track from Screenshot", "/track-from-screenshot"],
      ["Recommended", "/recommended"],
      ["Popular", "/home/popular-products"],
      ["Notifications", "/notifications"],
      ["Quick Checkout", "/quick-checkout"],
      ["Account", "/account"],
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
