import {
  addWatchedItem,
  resetWatchedItemsForTests,
} from "../features/watched-items/watchedItemsStore";
import { fireEvent, render, within } from "@testing-library/react-native";

import {
  loadProducts,
  setProductWatched,
} from "../features/api/productsClient";
import type { ProductPreview } from "../features/api/productPreviewClient";
import {
  listWatchedItems,
  removeWatchedItem,
  saveWatchedItem,
  updateWatchedItemAlert,
} from "../features/api/watchedItemsClient";
import { WatchedItemsProvider } from "../features/watched-items/WatchedItemsContext";
import { WatchedItemsScreen } from "../features/watched-items/WatchedItemsScreen";

jest.mock("../features/api/productsClient", () => ({
  loadProducts: jest.fn(),
  setProductWatched: jest.fn(),
}));

jest.mock("../features/api/watchedItemsClient", () => ({
  listWatchedItems: jest.fn(),
  removeWatchedItem: jest.fn(),
  saveWatchedItem: jest.fn(),
  updateWatchedItemAlert: jest.fn(),
}));

const product = {
  id: "hoodie",
  name: "Signature Hoodie",
  store: "Comfrt",
  price: "$49.00",
  available: null,
  imageUrl: null,
  checkedAt: null,
  watched: false,
};

describe("WatchedItemsScreen", () => {
  afterEach(resetWatchedItemsForTests);
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(loadProducts).mockResolvedValue({ ok: true, data: [product] });
    jest
      .mocked(setProductWatched)
      .mockResolvedValue({ ok: true, data: undefined });
  });

  it("moves a real catalog product into Watched Items and removes it when switched off", async () => {
    const screen = await render(<WatchedItemsScreen />);

    const watch = await screen.findByRole("switch", {
      name: "Watch Signature Hoodie",
    });
    expect(screen.getByText("No watched catalog products yet")).toBeTruthy();
    await fireEvent(watch, "valueChange", true);

    const watched = screen.getByTestId("watched-products");
    expect(await within(watched).findByText("Signature Hoodie")).toBeTruthy();
    expect(setProductWatched).toHaveBeenCalledWith("hoodie", true);

    await fireEvent(
      within(watched).getByRole("switch", { name: "Watch Signature Hoodie" }),
      "valueChange",
      false,
    );
    expect(
      await screen.findByText("No watched catalog products yet"),
    ).toBeTruthy();
    expect(setProductWatched).toHaveBeenLastCalledWith("hoodie", false);
  });

  it("adds a product by URL without changing the watched catalog products", async () => {
    jest.mocked(loadProducts).mockResolvedValue({
      ok: true,
      data: [{ ...product, watched: true }],
    });
    const previewProduct = jest
      .fn<Promise<ProductPreview>, [string]>()
      .mockResolvedValue({
        name: "LEGO Star Wars Set",
        priceCents: 6999,
        currency: "USD",
        sourceUrl: "https://www.amazon.com/dp/lego-star-wars",
        images: ["https://cdn.example.com/lego-star-wars.jpg"],
      });
    const savedItem = {
      id: "lego-watch",
      name: "LEGO Star Wars Set",
      store: "Amazon",
      currentPrice: "$69.99",
      targetPrice: "$59.99",
      imageUrl: "https://cdn.example.com/lego-star-wars.jpg",
      alertEnabled: true,
    };
    jest.mocked(listWatchedItems).mockResolvedValue([]);
    jest.mocked(saveWatchedItem).mockResolvedValue(savedItem);
    jest.mocked(removeWatchedItem).mockResolvedValue(undefined);
    jest.mocked(updateWatchedItemAlert).mockResolvedValue({
      ...savedItem,
      alertEnabled: false,
    });
    const screen = await render(
      <WatchedItemsProvider accessToken="test-token">
        <WatchedItemsScreen previewProduct={previewProduct} />
      </WatchedItemsProvider>,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Add item" }));
    await fireEvent.changeText(
      screen.getByLabelText("Product URL"),
      "https://www.amazon.com/dp/lego-star-wars",
    );
    await fireEvent.changeText(screen.getByLabelText("Target price"), "59.99");
    await fireEvent.press(
      screen.getByRole("button", { name: "Preview product" }),
    );
    expect(previewProduct).toHaveBeenCalledWith(
      "https://www.amazon.com/dp/lego-star-wars",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Watch item" }));

    expect(saveWatchedItem).toHaveBeenCalledWith("test-token", {
      name: savedItem.name,
      store: savedItem.store,
      currentPrice: savedItem.currentPrice,
      targetPrice: savedItem.targetPrice,
      imageUrl: savedItem.imageUrl,
      sourceUrl: "https://www.amazon.com/dp/lego-star-wars",
    });
    const links = within(screen.getByTestId("watched-product-links"));
    expect(links.getByText("LEGO Star Wars Set")).toBeTruthy();
    expect(links.getByText("$69.99")).toBeTruthy();
    expect(links.getByText("$59.99")).toBeTruthy();
    expect(
      links.getByLabelText("LEGO Star Wars Set product image"),
    ).toBeTruthy();
    const savedCatalog = within(screen.getByTestId("watched-products"));
    expect(savedCatalog.getByText("Signature Hoodie")).toBeTruthy();
    expect(setProductWatched).not.toHaveBeenCalled();

    const alert = links.getByRole("switch", {
      name: "LEGO Star Wars Set price alert",
    });
    await fireEvent(alert, "valueChange", false);
    expect(updateWatchedItemAlert).toHaveBeenCalledWith(
      "test-token",
      "lego-watch",
      false,
    );
    expect(
      links.getByRole("switch", { name: "LEGO Star Wars Set price alert" })
        .props.value,
    ).toBe(false);

    await fireEvent.press(
      links.getByRole("button", { name: "Unwatch LEGO Star Wars Set" }),
    );
    expect(removeWatchedItem).toHaveBeenCalledWith("test-token", "lego-watch");
    expect(links.queryByText("LEGO Star Wars Set")).toBeNull();
    expect(savedCatalog.getByText("Signature Hoodie")).toBeTruthy();
  });

  it("shows previously saved watches and keeps one visible when saving fails", async () => {
    jest.mocked(loadProducts).mockResolvedValue({
      ok: true,
      data: [{ ...product, watched: true }],
    });
    jest.mocked(setProductWatched).mockResolvedValueOnce({
      ok: false,
      failure: { kind: "network" },
    });
    const screen = await render(<WatchedItemsScreen />);

    const watch = await screen.findByRole("switch", {
      name: "Watch Signature Hoodie",
    });
    expect(watch.props.value).toBe(true);
    await fireEvent(watch, "valueChange", false);

    expect(
      await screen.findByText("Unable to update this watch. Try again."),
    ).toBeTruthy();
    expect(
      screen.getByRole("switch", { name: "Watch Signature Hoodie" }).props
        .value,
    ).toBe(true);
  });
  it("opens details for a screenshot item from the device list", async () => {
    addWatchedItem({
      id: "screenshot-1",
      name: "Screenshot product",
      store: "Shop",
      currentPrice: "$49.99",
      targetPrice: "$40.00",
      alertEnabled: true,
      screenshotUri: "file:///product.png",
    });
    const push = jest.fn();
    const screen = await render(
      <WatchedItemsScreen navigation={{ replace: jest.fn(), push }} />,
    );
    await fireEvent.press(
      screen.getByRole("button", {
        name: "View details for Screenshot product",
      }),
    );
    expect(push).toHaveBeenCalledWith("/watched-items/screenshot-1");
  });
  it("adds an item with a target price and removes it locally", async () => {
    const screen = await render(<WatchedItemsScreen />);

    expect(screen.getByText("No device items yet")).toBeTruthy();

    await fireEvent.press(
      screen.getByRole("button", { name: "Add manual item" }),
    );
    await fireEvent.changeText(
      screen.getByLabelText("Product name"),
      "LEGO Star Wars Set",
    );
    await fireEvent.changeText(screen.getByLabelText("Store"), "Amazon");
    await fireEvent.changeText(screen.getByLabelText("Current price"), "69.99");
    await fireEvent.changeText(screen.getByLabelText("Target price"), "59.99");
    await fireEvent.press(screen.getByRole("button", { name: "Watch item" }));

    expect(screen.getByText("LEGO Star Wars Set")).toBeTruthy();
    expect(screen.getByText("Target price: $59.99")).toBeTruthy();

    await fireEvent.press(
      screen.getByRole("button", { name: "Unwatch LEGO Star Wars Set" }),
    );

    expect(screen.getByText("No device items yet")).toBeTruthy();
  });
});
