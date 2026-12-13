import { fireEvent, render, within } from "@testing-library/react-native";

import {
  loadProducts,
  setProductWatched,
} from "../features/api/productsClient";
import { WatchedItemsScreen } from "../features/watched-items/WatchedItemsScreen";

jest.mock("../features/api/productsClient", () => ({
  loadProducts: jest.fn(),
  setProductWatched: jest.fn(),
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
  beforeEach(() => {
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
    expect(screen.getByText("No watched items yet")).toBeTruthy();
    await fireEvent(watch, "valueChange", true);

    const watched = screen.getByTestId("watched-products");
    expect(await within(watched).findByText("Signature Hoodie")).toBeTruthy();
    expect(setProductWatched).toHaveBeenCalledWith("hoodie", true);

    await fireEvent(
      within(watched).getByRole("switch", { name: "Watch Signature Hoodie" }),
      "valueChange",
      false,
    );
    expect(await screen.findByText("No watched items yet")).toBeTruthy();
    expect(setProductWatched).toHaveBeenLastCalledWith("hoodie", false);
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
});
