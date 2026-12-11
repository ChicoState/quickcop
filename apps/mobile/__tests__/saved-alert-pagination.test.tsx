import { fireEvent, render } from "@testing-library/react-native";
import { SavedProductAlerts } from "../features/product-alerts/SavedProductAlerts";
import { loadProductAlertsPage } from "../features/api/productAlertClient";
jest.mock("../features/api/productAlertClient", () => ({
  loadProductAlertsPage: jest.fn(),
}));
const alert = (id: string, name: string) => ({
  id,
  name,
  productId: id,
  type: "restock",
  enabled: true,
  channels: ["push"],
  thresholdPercent: null,
  baselineMinor: null,
  anyStore: true,
  storeIds: [],
});
it("loads the next saved-alert page", async () => {
  (loadProductAlertsPage as jest.Mock)
    .mockResolvedValueOnce({ items: [alert("a", "First")], nextCursor: "a" })
    .mockResolvedValueOnce({ items: [alert("b", "Second")], nextCursor: null });
  const screen = await render(<SavedProductAlerts />);
  await screen.findByText("First");
  await fireEvent.press(
    screen.getByRole("button", { name: "Load more alerts" }),
  );
  expect(await screen.findByText("Second")).toBeTruthy();
  expect(loadProductAlertsPage).toHaveBeenLastCalledWith("a");
});
