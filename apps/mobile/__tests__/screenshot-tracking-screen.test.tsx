jest.mock("expo-image-picker", () => ({
  MediaTypeOptions: { Images: "Images" },
  launchImageLibraryAsync: jest.fn(),
  requestMediaLibraryPermissionsAsync: jest.fn(),
}));
jest.mock("../features/api/screenshotRecognitionClient", () => ({
  recognizeScreenshots: jest.fn().mockResolvedValue({
    ok: false,
    failure: "network",
  }),
}));

import * as ImagePicker from "expo-image-picker";
import { fireEvent, render } from "@testing-library/react-native";
import { recognizeScreenshots } from "../features/api/screenshotRecognitionClient";

import {
  ScreenshotTrackingScreen,
  validateScreenshotProduct,
} from "../features/screenshot-tracking/ScreenshotTrackingScreen";
import {
  getWatchedItems,
  resetWatchedItemsForTests,
} from "../features/watched-items/watchedItemsStore";

const requestPermission =
  ImagePicker.requestMediaLibraryPermissionsAsync as jest.Mock;
const launchPicker = ImagePicker.launchImageLibraryAsync as jest.Mock;
const recognizeScreenshotMock = recognizeScreenshots as jest.Mock;

describe("ScreenshotTrackingScreen", () => {
  beforeEach(() => {
    resetWatchedItemsForTests();
    requestPermission.mockResolvedValue({ granted: true });
    launchPicker.mockResolvedValue({
      canceled: false,
      assets: [{ uri: "file:///product.png" }],
    });
    recognizeScreenshotMock.mockResolvedValue({
      ok: false,
      failure: "network",
    });
  });

  it("selects and previews a screenshot", async () => {
    const screen = await render(<ScreenshotTrackingScreen />);

    await fireEvent.press(
      screen.getByRole("button", { name: "Choose product screenshot" }),
    );

    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(launchPicker).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Selected product screenshot")).toBeTruthy();
  });

  it("shows validation errors for a missing screenshot and invalid price", async () => {
    expect(
      validateScreenshotProduct(null, {
        productName: "Product",
        store: "Store",
        productUrl: "",
        displayedPrice: "",
        availability: "unknown",
        targetPrice: "20",
      }),
    ).toBe("Select a product screenshot first.");
    expect(
      validateScreenshotProduct("file:///product.png", {
        productName: "Product",
        store: "Store",
        productUrl: "",
        displayedPrice: "",
        availability: "unknown",
        targetPrice: "not-a-price",
      }),
    ).toBe("Enter a valid target price greater than zero.");
    expect(
      validateScreenshotProduct("file:///product.png", {
        productName: "",
        store: "Store",
        productUrl: "",
        displayedPrice: "",
        availability: "unknown",
        targetPrice: "20",
      }),
    ).toBe("Enter a product name.");

    const screen = await render(<ScreenshotTrackingScreen />);
    await fireEvent.press(
      screen.getByRole("button", { name: "Review and add to Watched Items" }),
    );
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("navigates from the hamburger menu and hands off the item locally", async () => {
    const replace = jest.fn();
    const screen = await render(
      <ScreenshotTrackingScreen navigation={{ replace }} />,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Open menu" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "Track from Screenshot" }),
    );
    expect(replace).toHaveBeenCalledWith("/track-from-screenshot");

    await fireEvent.press(
      screen.getByRole("button", { name: "Choose product screenshot" }),
    );
    await fireEvent.changeText(
      screen.getByLabelText("Product name"),
      "Example running shoes",
    );
    await fireEvent.changeText(
      screen.getByLabelText("Store or website"),
      "Example Store",
    );
    await fireEvent.changeText(screen.getByLabelText("Target price"), "89.99");
    await fireEvent.press(
      screen.getByRole("button", { name: "Review and add to Watched Items" }),
    );

    expect(getWatchedItems()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Example running shoes",
          screenshotUri: "file:///product.png",
          targetPrice: "$89.99",
        }),
      ]),
    );
    expect(screen.getByText(/Added locally/)).toBeTruthy();
  });

  it("prefills editable fields from successful recognition", async () => {
    recognizeScreenshotMock.mockResolvedValue({
      ok: true,
      data: {
        productName: "Recognized headphones",
        retailer: "Example Retailer",
        displayedPrice: "$129.99",
        availability: "in_stock",
        missingFields: [],
        conflicts: [],
        differentProducts: false,
        needsConfirmation: false,
      },
    });
    const screen = await render(<ScreenshotTrackingScreen />);

    await fireEvent.press(
      screen.getByRole("button", { name: "Choose product screenshot" }),
    );

    expect(screen.getByLabelText("Product name").props.value).toBe(
      "Recognized headphones",
    );
    expect(screen.getByLabelText("Store or website").props.value).toBe(
      "Example Retailer",
    );
    expect(
      screen.getByLabelText("Displayed screenshot price").props.value,
    ).toBe("$129.99");
    expect(screen.getByLabelText("Availability").props.value).toBe("in_stock");
  });

  it("shows progress feedback while multi-image recognition is pending", async () => {
    recognizeScreenshotMock.mockReturnValue(new Promise(() => undefined));
    const screen = await render(<ScreenshotTrackingScreen />);

    await fireEvent.press(
      screen.getByRole("button", { name: "Choose product screenshot" }),
    );

    expect(
      screen.getByText(/Gemini is checking the images together/),
    ).toBeTruthy();
  });
});
