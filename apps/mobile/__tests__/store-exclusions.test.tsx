import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { StoreExclusions } from "../features/product-alerts/StoreExclusions";
import {
  loadAlertStoreExclusionsPage,
  setAlertStoreExcluded,
} from "../features/api/productAlertClient";
jest.mock("../features/api/productAlertClient", () => ({
  loadAlertStoreExclusionsPage: jest.fn(),
  setAlertStoreExcluded: jest.fn(),
}));

describe("store exclusions", () => {
  it("saves the user's selection and shows the resulting status", async () => {
    (loadAlertStoreExclusionsPage as jest.Mock).mockResolvedValue({
      items: [{ id: "s", name: "Shop", excluded: false }],
      nextCursor: null,
    });
    (setAlertStoreExcluded as jest.Mock).mockResolvedValue(true);
    const screen = await render(<StoreExclusions />);
    await screen.findByText("Shop");
    await fireEvent(
      screen.getByRole("switch", { name: "Exclude Shop" }),
      "valueChange",
      true,
    );
    await waitFor(() =>
      expect(setAlertStoreExcluded).toHaveBeenCalledWith("s", true),
    );
    expect(screen.getByText("Excluded")).toBeTruthy();
  });
  it("shows an error and leaves the status unchanged when saving fails", async () => {
    (loadAlertStoreExclusionsPage as jest.Mock).mockResolvedValue({
      items: [{ id: "s", name: "Shop", excluded: false }],
      nextCursor: null,
    });
    (setAlertStoreExcluded as jest.Mock).mockResolvedValue(false);
    const screen = await render(<StoreExclusions />);
    await screen.findByText("Shop");
    await fireEvent(
      screen.getByRole("switch", { name: "Exclude Shop" }),
      "valueChange",
      true,
    );
    expect(
      await screen.findByText("Unable to update this store. Try again."),
    ).toBeTruthy();
    expect(screen.getByText("Included")).toBeTruthy();
  });
  it("loads additional stores using the next cursor", async () => {
    (loadAlertStoreExclusionsPage as jest.Mock)
      .mockReset()
      .mockResolvedValueOnce({
        items: [{ id: "a", name: "First", excluded: false }],
        nextCursor: "a",
      })
      .mockResolvedValueOnce({
        items: [{ id: "b", name: "Second", excluded: true }],
        nextCursor: null,
      });
    const screen = await render(<StoreExclusions />);
    await screen.findByText("First");
    await fireEvent.press(
      screen.getByRole("button", { name: "Load more stores" }),
    );
    expect(await screen.findByText("Second")).toBeTruthy();
    expect(loadAlertStoreExclusionsPage).toHaveBeenLastCalledWith("a");
  });
});
