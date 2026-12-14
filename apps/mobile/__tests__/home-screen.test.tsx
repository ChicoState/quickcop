jest.mock("../lib/supabase", () => ({
  supabase: { auth: { signOut: jest.fn() } },
}));

jest.mock("../features/products/ProductCard", () => ({
  ProductCard: ({
    name,
    imageUrl,
    targetPrice,
  }: {
    name: string;
    imageUrl?: string;
    targetPrice?: string;
  }) => {
    return (
      <>
        <MockText testID="shared-product-card">{name}</MockText>
        {targetPrice && <MockText>{`Your target: ${targetPrice}`}</MockText>}
        {imageUrl && (
          <MockText accessibilityLabel={`${name} product image`}>
            image
          </MockText>
        )}
      </>
    );
  },
}));

import {
  fireEvent,
  render,
  waitFor,
  within,
} from "@testing-library/react-native";
import { Text as MockText } from "react-native";

jest.mock("../features/api/productsClient", () => ({
  loadProducts: jest.fn().mockResolvedValue({
    ok: true,
    data: [
      {
        id: "popular-1",
        name: "Popular Product 1",
        store: "Amazon",
        price: "$19.99",
        available: true,
        imageUrl: null,
        checkedAt: "2026-11-08T00:00:00.000Z",
      },
      {
        id: "popular-2",
        name: "Popular Product 2",
        store: "Target",
        price: "$49.99",
        available: false,
        imageUrl: null,
        checkedAt: "2026-11-08T00:00:00.000Z",
      },
    ],
  }),
}));

import { loadProducts } from "../features/api/productsClient";
import { HomeScreen } from "../features/home/HomeScreen";
import { WatchedItemsProvider } from "../features/watched-items/WatchedItemsContext";
import type { WatchedItem } from "../features/api/watchedItemsClient";

describe("HomeScreen", () => {
  it("shows only selected products in the Watched Items section", async () => {
    const products = await loadProducts();
    if (!products.ok) throw new Error("Expected catalog fixtures");
    jest.mocked(loadProducts).mockResolvedValueOnce({
      ok: true,
      data: products.data.map((product) => ({
        ...product,
        watched: product.id === "popular-2",
      })),
    });

    const screen = await render(
      <HomeScreen onLogout={jest.fn()} onOpenNotifications={jest.fn()} />,
    );

    const watched = within(screen.getByTestId("home-watched-items"));
    expect(await watched.findByText("Popular Product 2")).toBeTruthy();
    expect(watched.queryByText("Popular Product 1")).toBeNull();
  });

  it("refreshes the watched list when Home comes back into focus", async () => {
    const products = await loadProducts();
    if (!products.ok) throw new Error("Expected catalog fixtures");
    const callbacks = { onLogout: jest.fn(), onOpenNotifications: jest.fn() };
    const screen = await render(<HomeScreen {...callbacks} />);

    expect(await screen.findByText("No watched items yet")).toBeTruthy();
    await screen.rerender(<HomeScreen {...callbacks} active={false} />);
    jest.mocked(loadProducts).mockResolvedValueOnce({
      ok: true,
      data: products.data.map((product) => ({ ...product, watched: true })),
    });
    await screen.rerender(<HomeScreen {...callbacks} active />);
    const watched = within(screen.getByTestId("home-watched-items"));
    expect(await watched.findAllByTestId("shared-product-card")).toHaveLength(
      2,
    );

    await screen.rerender(<HomeScreen {...callbacks} active={false} />);
    await screen.rerender(<HomeScreen {...callbacks} active />);
    expect(await screen.findByText("No watched items yet")).toBeTruthy();
  });

  it("renders homepage products with the shared ProductCard", async () => {
    const screen = await render(
      <HomeScreen onLogout={jest.fn()} onOpenNotifications={jest.fn()} />,
    );

    await waitFor(() =>
      expect(screen.getAllByTestId("shared-product-card")).toHaveLength(4),
    );
    expect(screen.queryByText("Product Name")).toBeNull();
    expect(screen.getAllByText("Popular Product 1")).toHaveLength(2);
  });

  it("retries a failed catalog request and shows products", async () => {
    jest.mocked(loadProducts).mockResolvedValueOnce({
      ok: false,
      failure: { kind: "network" },
    });
    const screen = await render(
      <HomeScreen onLogout={jest.fn()} onOpenNotifications={jest.fn()} />,
    );

    expect(
      await screen.findByText("Unable to load products right now."),
    ).toBeTruthy();
    expect(screen.queryByText("Loading products...")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(screen.getAllByTestId("shared-product-card")).toHaveLength(4),
    );
  });

  it("shows an empty catalog after loading completes", async () => {
    jest.mocked(loadProducts).mockResolvedValueOnce({ ok: true, data: [] });
    const screen = await render(
      <HomeScreen onLogout={jest.fn()} onOpenNotifications={jest.fn()} />,
    );

    expect(
      await screen.findByText("No products are available right now."),
    ).toBeTruthy();
    expect(screen.queryByText("Loading products...")).toBeNull();
  });

  it("opens Watched Items from the homepage section", async () => {
    const onOpenWatchedItems = jest.fn();
    const screen = await render(
      <HomeScreen
        onLogout={jest.fn()}
        onOpenNotifications={jest.fn()}
        onOpenWatchedItems={onOpenWatchedItems}
      />,
    );

    await fireEvent.press(
      screen.getByRole("button", { name: "View watched items" }),
    );

    expect(onOpenWatchedItems).toHaveBeenCalledTimes(1);
  });

  it("opens Watched Items from the menu", async () => {
    const onOpenWatchedItems = jest.fn();
    const screen = await render(
      <HomeScreen
        onLogout={jest.fn()}
        onOpenNotifications={jest.fn()}
        onOpenWatchedItems={onOpenWatchedItems}
      />,
    );

    await fireEvent.press(screen.getByRole("button", { name: "Open menu" }));
    await fireEvent.press(
      screen.getByRole("button", { name: "Watched Items" }),
    );

    expect(onOpenWatchedItems).toHaveBeenCalledTimes(1);
  });

  it("renders shared watched items and their scraper image on the homepage", async () => {
    const watchedItem: WatchedItem = {
      id: "lego",
      name: "LEGO Star Wars Set",
      store: "Amazon",
      currentPrice: "$69.99",
      targetPrice: "$59.99",
      alertEnabled: true,
      imageUrl: "https://cdn.example.com/lego-star-wars.jpg",
    };
    const screen = await render(
      <WatchedItemsProvider initialItems={[watchedItem]}>
        <HomeScreen onLogout={jest.fn()} onOpenNotifications={jest.fn()} />
      </WatchedItemsProvider>,
    );

    expect(screen.getByText("LEGO Star Wars Set")).toBeTruthy();
    expect(screen.getByText("Your target: $59.99")).toBeTruthy();
    expect(
      screen.getByLabelText("LEGO Star Wars Set product image"),
    ).toBeTruthy();
  });
});
