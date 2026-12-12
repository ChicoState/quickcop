import { render } from "@testing-library/react-native";
import { ProductCard } from "../features/products/ProductCard";

describe("ProductCard stock status", () => {
  it("shows an unknown state when a store check fails", async () => {
    const screen = await render(
      <ProductCard
        name="Product"
        store="Store"
        price=""
        available={false}
        stockStatus="unknown"
      />,
    );
    expect(screen.getByText("Stock unknown")).toBeTruthy();
    expect(screen.queryByText("Out of Stock")).toBeNull();
  });
});
