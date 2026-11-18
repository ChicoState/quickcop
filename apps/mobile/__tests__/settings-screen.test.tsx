import { fireEvent, render } from "@testing-library/react-native";

import { SettingsScreen } from "../features/settings/SettingsScreen";
import { ThemeProvider } from "../features/settings/ThemeProvider";
import {
  defaultSettingsPreferences,
  getSettingsPreferences,
  resetSettingsPreferencesForTests,
} from "../features/settings/settingsPreferences";

async function renderSettings() {
  return render(
    <ThemeProvider>
      <SettingsScreen navigation={{ replace: jest.fn(), push: jest.fn() }} />
    </ThemeProvider>,
  );
}

describe("SettingsScreen", () => {
  afterEach(() => resetSettingsPreferencesForTests());

  it("saves theme, notification, and shopping preferences", async () => {
    const view = await renderSettings();

    await fireEvent.press(view.getByRole("radio", { name: "Light Mode" }));
    await fireEvent(
      view.getByRole("switch", { name: "Price Drop Alerts" }),
      "valueChange",
      true,
    );
    await fireEvent(
      view.getByRole("switch", { name: "Restock Alerts" }),
      "valueChange",
      true,
    );
    await fireEvent(
      view.getByRole("switch", { name: "Auto-fill Checkout" }),
      "valueChange",
      true,
    );
    await fireEvent.changeText(
      view.getByLabelText("Default maximum purchase price"),
      "125",
    );
    await fireEvent.press(
      view.getByRole("button", { name: "Save shopping preferences" }),
    );

    expect(getSettingsPreferences()).toMatchObject({
      theme: "light",
      priceDropAlerts: true,
      restockAlerts: true,
      autoFillCheckout: true,
      maximumPurchasePrice: "125",
    });
  });

  it("rejects an invalid default spending limit and opens account information", async () => {
    const push = jest.fn();
    const view = await render(
      <ThemeProvider>
        <SettingsScreen navigation={{ replace: jest.fn(), push }} />
      </ThemeProvider>,
    );

    await fireEvent.changeText(
      view.getByLabelText("Default maximum purchase price"),
      "-5",
    );
    await fireEvent.press(
      view.getByRole("button", { name: "Save shopping preferences" }),
    );

    expect(
      view.getByText("Enter a valid maximum purchase price."),
    ).toBeTruthy();
    await fireEvent.press(
      view.getByRole("button", { name: "Account Information" }),
    );
    expect(push).toHaveBeenCalledWith("/account");
    expect(defaultSettingsPreferences.theme).toBe("dark");
  });
});
