import {
  defaultSettingsPreferences,
  getSettingsPreferences,
  resetSettingsPreferencesForTests,
  setSettingsPreferences,
  validateMaximumPurchasePrice,
} from "../features/settings/settingsPreferences";

describe("settings preferences", () => {
  afterEach(() => resetSettingsPreferencesForTests());

  it("defaults to dark mode and persists shopping and notification preferences", () => {
    expect(getSettingsPreferences()).toEqual(defaultSettingsPreferences);

    setSettingsPreferences({
      ...defaultSettingsPreferences,
      theme: "light",
      priceDropAlerts: true,
      restockAlerts: true,
      autoFillCheckout: true,
      maximumPurchasePrice: "125.00",
    });

    expect(getSettingsPreferences()).toMatchObject({
      theme: "light",
      priceDropAlerts: true,
      restockAlerts: true,
      autoFillCheckout: true,
      maximumPurchasePrice: "125.00",
    });
  });

  it("validates a non-negative default spending limit", () => {
    expect(validateMaximumPurchasePrice("")).toBe(
      "Enter a default maximum purchase price.",
    );
    expect(validateMaximumPurchasePrice("-1")).toBe(
      "Enter a valid maximum purchase price.",
    );
    expect(validateMaximumPurchasePrice("not-a-price")).toBe(
      "Enter a valid maximum purchase price.",
    );
    expect(validateMaximumPurchasePrice("125 dollars")).toBe(
      "Enter a valid maximum purchase price.",
    );
    expect(validateMaximumPurchasePrice("125.00")).toBeNull();
  });
});
