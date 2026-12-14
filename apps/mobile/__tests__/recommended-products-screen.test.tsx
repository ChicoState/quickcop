import { fireEvent, render } from "@testing-library/react-native";

import { RecommendedProductsScreen } from "../features/recommended-products/RecommendedProductsScreen";

jest.mock("../features/api/productsClient", () => ({
  loadProducts: jest.fn().mockResolvedValue({
    ok: true,
    data: [
      {
        id: "hoodie",
        name: "Signature Hoodie",
        store: "Comfrt",
        price: "$49.00",
        available: false,
        imageUrl: null,
        checkedAt: "2026-11-08T00:00:00.000Z",
      },
      {
        id: "pillow",
        name: "Down Pillow",
        store: "Brooklinen",
        price: "$99.00",
        available: true,
        imageUrl: null,
        checkedAt: "2026-11-08T00:00:00.000Z",
      },
    ],
  }),
}));

describe("RecommendedProductsScreen", () => {
  it("shows tracked products with stores and prices", async () => {
    const screen = await render(<RecommendedProductsScreen />);

    expect(screen.getByText("Recommended Products")).toBeTruthy();
    expect(await screen.findByText("Down Pillow")).toBeTruthy();
    expect(screen.getByText("Brooklinen")).toBeTruthy();
    expect(screen.getByText("$99.00")).toBeTruthy();
    expect(
      screen
        .getAllByText(/^(In Stock|Out of Stock)$/)
        .map((badge) => badge.props.children),
    ).toEqual(["In Stock", "Out of Stock"]);
  });

  it("filters recommendations by product or store", async () => {
    const screen = await render(<RecommendedProductsScreen />);
    expect(await screen.findByText("Signature Hoodie")).toBeTruthy();

    await fireEvent.changeText(
      screen.getByLabelText("Search recommended products"),
      "comfrt",
    );

    expect(screen.getByText("Signature Hoodie")).toBeTruthy();
    expect(screen.queryByText("Down Pillow")).toBeNull();
  });
});
