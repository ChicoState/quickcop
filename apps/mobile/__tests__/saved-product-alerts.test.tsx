import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { SavedProductAlerts } from "../features/product-alerts/SavedProductAlerts";
import {
  deleteProductAlert,
  loadProductAlerts,
  setProductAlertEnabled,
  resetProductAlertBaseline,
  updatePriceAlert,
  updateRestockAlert,
  loadEligibleAlertStores,
} from "../features/api/productAlertClient";

jest.mock("../features/api/productAlertClient", () => ({
  loadProductAlerts: jest.fn(),
  loadProductAlertsPage: (...args: unknown[]) =>
    mockLoad(...args).then((items: unknown) =>
      items === null ? null : { items, nextCursor: null },
    ),
  deleteProductAlert: jest.fn(),
  setProductAlertEnabled: jest.fn(),
  resetProductAlertBaseline: jest.fn(),
  updatePriceAlert: jest.fn(),
  updateRestockAlert: jest.fn(),
  loadEligibleAlertStores: jest.fn(),
}));
const mockLoad = loadProductAlerts as jest.Mock;
const mockDelete = deleteProductAlert as jest.Mock;

describe("saved product alerts", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });
  it("shows saved alert details and requires confirmation before deleting", async () => {
    mockLoad.mockResolvedValue([
      {
        id: "one",
        productId: "p",
        name: "Shoes",
        type: "price_drop",
        enabled: true,
        thresholdPercent: 20,
        baselineMinor: 10000,
        channels: ["push"],
      },
    ]);
    mockDelete.mockResolvedValue(true);
    const screen = await render(<SavedProductAlerts />);
    expect(await screen.findByText("Shoes")).toBeTruthy();
    expect(screen.getByText(/20%/)).toBeTruthy();
    await fireEvent.press(
      screen.getByRole("button", { name: "Delete Shoes alert" }),
    );
    expect(mockDelete).not.toHaveBeenCalled();
    await fireEvent.press(
      screen.getByRole("button", { name: "Confirm delete Shoes alert" }),
    );
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith("one"));
    expect(await screen.findByText("No saved alerts yet.")).toBeTruthy();
  });
  it("offers a retry when loading fails", async () => {
    mockLoad.mockResolvedValueOnce(null).mockResolvedValueOnce([]);
    const screen = await render(<SavedProductAlerts />);
    expect(
      await screen.findByText("Unable to load saved alerts."),
    ).toBeTruthy();
    await fireEvent.press(
      screen.getByRole("button", { name: "Retry loading alerts" }),
    );
    expect(await screen.findByText("No saved alerts yet.")).toBeTruthy();
  });
  it("pauses an alert and reflects the saved state", async () => {
    mockLoad.mockResolvedValue([
      {
        id: "one",
        productId: "p",
        name: "Shoes",
        type: "price_drop",
        enabled: true,
        thresholdPercent: 20,
        baselineMinor: 10000,
        channels: ["push"],
      },
    ]);
    (setProductAlertEnabled as jest.Mock).mockResolvedValue(true);
    const screen = await render(<SavedProductAlerts />);
    await screen.findByText("Shoes");
    await fireEvent.press(
      screen.getByRole("button", { name: "Pause Shoes alert" }),
    );
    expect(setProductAlertEnabled).toHaveBeenCalledWith("one", false);
    expect(await screen.findByText(/Paused/)).toBeTruthy();
  });
  it("confirms a baseline reset and displays the new price", async () => {
    mockLoad.mockResolvedValue([
      {
        id: "one",
        productId: "p",
        name: "Shoes",
        type: "price_drop",
        enabled: true,
        thresholdPercent: 20,
        baselineMinor: 10000,
        channels: ["push"],
      },
    ]);
    (resetProductAlertBaseline as jest.Mock).mockResolvedValue({
      baselineMinor: 12000,
    });
    const screen = await render(<SavedProductAlerts />);
    await screen.findByText("Shoes");
    await fireEvent.press(
      screen.getByRole("button", { name: "Reset Shoes baseline" }),
    );
    expect(resetProductAlertBaseline).not.toHaveBeenCalled();
    await fireEvent.press(
      screen.getByRole("button", { name: "Confirm reset Shoes baseline" }),
    );
    expect(await screen.findByText("Baseline: $120.00")).toBeTruthy();
  });
  it("edits the threshold without offering unfinished delivery channels", async () => {
    mockLoad.mockResolvedValue([
      {
        id: "one",
        productId: "p",
        name: "Shoes",
        type: "price_drop",
        enabled: true,
        thresholdPercent: 20,
        baselineMinor: 10000,
        channels: ["push"],
      },
    ]);
    (updatePriceAlert as jest.Mock).mockResolvedValue(true);
    const screen = await render(<SavedProductAlerts />);
    await screen.findByText("Shoes");
    await fireEvent.press(
      screen.getByRole("button", { name: "Edit Shoes alert" }),
    );
    await fireEvent.changeText(
      screen.getByLabelText("Price drop percentage"),
      "15",
    );
    expect(screen.queryByRole("checkbox", { name: "email" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "sms" })).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: "Save Shoes alert" }),
    );
    expect(updatePriceAlert).toHaveBeenCalledWith("one", 15, ["push"]);
    expect(await screen.findByText(/15%/)).toBeTruthy();
  });
  it("edits a restock alert with a selected store", async () => {
    mockLoad.mockResolvedValue([
      {
        id: "one",
        productId: "p",
        name: "Shoes",
        type: "restock",
        enabled: true,
        thresholdPercent: null,
        baselineMinor: null,
        channels: ["push"],
        anyStore: true,
        storeIds: [],
      },
    ]);
    (loadEligibleAlertStores as jest.Mock).mockResolvedValue([
      { id: "store", name: "Shop" },
    ]);
    (updateRestockAlert as jest.Mock).mockResolvedValue(true);
    const screen = await render(<SavedProductAlerts />);
    await screen.findByText("Shoes");
    await fireEvent.press(
      screen.getByRole("button", { name: "Edit Shoes alert" }),
    );
    await screen.findByRole("radio", { name: "Selected stores" });
    await fireEvent.press(
      screen.getByRole("radio", { name: "Selected stores" }),
    );
    await fireEvent.press(screen.getByRole("checkbox", { name: "Shop" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "Save Shoes alert" }),
    );
    expect(updateRestockAlert).toHaveBeenCalledWith("one", ["store"], ["push"]);
  });
});
