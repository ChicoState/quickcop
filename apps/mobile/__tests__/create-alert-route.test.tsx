import { render } from "@testing-library/react-native";
import { Text as MockText } from "react-native";
import CreateAlertRoute from "../app/(protected)/create-alert";

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: jest.fn(),
}));
jest.mock("../features/product-alerts/AlertCreationContainer", () => ({
  AlertCreationContainer: ({ productName }: { productName: string }) => (
    <MockText>{`Form for ${productName}`}</MockText>
  ),
}));
const params = jest.requireMock("expo-router")
  .useLocalSearchParams as jest.Mock;

describe("CreateAlertRoute", () => {
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED;
  });
  it("does not expose the unfinished feature by default", async () => {
    params.mockReturnValue({
      productId: "11111111-1111-4111-8111-111111111111",
      productName: "Product",
    });
    const screen = await render(<CreateAlertRoute />);
    expect(screen.getByText("Alert creation is unavailable.")).toBeTruthy();
  });
  it("rejects malformed product parameters even when enabled", async () => {
    process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED = "true";
    params.mockReturnValue({ productId: "invalid", productName: "Product" });
    const screen = await render(<CreateAlertRoute />);
    expect(screen.getByText("Alert creation is unavailable.")).toBeTruthy();
  });
  it("opens the creation flow for a valid product when enabled", async () => {
    process.env.EXPO_PUBLIC_PRODUCT_ALERTS_ENABLED = "true";
    params.mockReturnValue({
      productId: "11111111-1111-4111-8111-111111111111",
      productName: "Product",
    });
    const screen = await render(<CreateAlertRoute />);
    expect(screen.getByText("Form for Product")).toBeTruthy();
  });
});
