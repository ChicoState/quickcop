import { getCartItems, resetCartForTests } from "../features/cart/cartStore";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { Image } from "expo-image";

jest.mock("expo-image", () => ({ Image: jest.fn(() => null) }));

jest.mock("../features/api/productsClient", () => ({
  loadProducts: jest.fn().mockResolvedValue({
    ok: true,
    data: [
      {
        id: "switch-2",
        catalogId: "11111111-1111-4111-8111-111111111111",
        name: "Nintendo Switch 2",
        store: "Target",
        price: "$449.99",
        available: true,
        imageUrl: "https://cdn.example.com/switch.png",
        checkedAt: "2026-11-08T00:00:00.000Z",
      },
      {
        id: "headphones",
        name: "Sony WH-1000XM6",
        store: "Amazon",
        price: "$398.00",
        available: true,
        imageUrl: null,
        checkedAt: "2026-11-08T00:00:00.000Z",
      },
      {
        id: "pokemon-etb",
        name: "Pokémon TCG: Prismatic Evolutions ETB",
        store: "Walmart",
        price: "$54.97",
        available: false,
        imageUrl: null,
        checkedAt: "2026-11-08T00:00:00.000Z",
      },
    ],
  }),
}));

import { loadProducts } from "../features/api/productsClient";
import { PopularProductsScreen } from "../features/popular-products/PopularProductsScreen";

describe("PopularProductsScreen", () => {
  afterEach(resetCartForTests);

  it("keeps alert creation hidden unless enabled by its parent", async () => {
    const screen = await render(<PopularProductsScreen />);
    await waitFor(() =>
      expect(screen.getByText("Nintendo Switch 2")).toBeTruthy(),
    );
    expect(
      screen.queryByLabelText("Create alert for Nintendo Switch 2"),
    ).toBeNull();
  });

  it("opens alert creation with the catalog ID when enabled", async () => {
    const onCreateAlert = jest.fn();
    const screen = await render(
      <PopularProductsScreen onCreateAlert={onCreateAlert} />,
    );
    await waitFor(() =>
      expect(screen.getByText("Nintendo Switch 2")).toBeTruthy(),
    );
    await fireEvent.press(
      screen.getByLabelText("Create alert for Nintendo Switch 2"),
    );
    expect(onCreateAlert).toHaveBeenCalledWith(
      "11111111-1111-4111-8111-111111111111",
      "Nintendo Switch 2",
    );
  });
  beforeEach(() => {
    jest.mocked(Image).mockClear();
  });

  it("loads products after retrying a failed request", async () => {
    jest.mocked(loadProducts).mockResolvedValueOnce({
      ok: false,
      failure: { kind: "network" },
    });
    const screen = await render(<PopularProductsScreen />);

    expect(
      await screen.findByText("Unable to load products right now."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Nintendo Switch 2")).toBeTruthy();
  });

  it("shows products with their stores and prices", async () => {
    const screen = await render(<PopularProductsScreen />);

    await waitFor(() => {
      expect(screen.getByText("Nintendo Switch 2")).toBeTruthy();
    });
    expect(screen.getByText("Nintendo Switch 2")).toBeTruthy();
    expect(screen.getByText("Target")).toBeTruthy();
    expect(screen.getByText("$449.99")).toBeTruthy();
    expect(
      jest.mocked(Image).mock.calls.map(([props]) => props.source),
    ).toEqual([{ uri: "https://cdn.example.com/switch.png" }]);
  });

  it("filters products by search text", async () => {
    const screen = await render(<PopularProductsScreen />);

    await waitFor(() =>
      expect(screen.getByText("Sony WH-1000XM6")).toBeTruthy(),
    );

    await fireEvent.changeText(
      screen.getByLabelText("Search popular products"),
      "sony",
    );

    expect(screen.getByText("Sony WH-1000XM6")).toBeTruthy();
    expect(screen.queryByText("Nintendo Switch 2")).toBeNull();
  });

  it("shows stock status for unavailable products", async () => {
    const screen = await render(<PopularProductsScreen />);

    await waitFor(() => {
      expect(screen.getByText("Out of Stock")).toBeTruthy();
      expect(screen.getByText("$54.97")).toBeTruthy();
    });
  });
  it("adds a popular product to the cart", async () => {
    const screen = await render(<PopularProductsScreen />);

    await fireEvent.press(
      await screen.findByRole("button", {
        name: "Add Nintendo Switch 2 to cart",
      }),
    );

    expect(getCartItems()).toEqual([
      expect.objectContaining({
        name: "Nintendo Switch 2",
        retailer: "Target",
        price: 449.99,
      }),
    ]);
  });
});
