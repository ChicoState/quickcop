import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { AlertCreationContainer } from "../features/product-alerts/AlertCreationContainer";

jest.mock("../features/api/productAlertClient", () => ({
  loadEligibleAlertStores: jest.fn(),
  createProductAlert: jest.fn(),
}));
jest.mock("../features/auth/AuthProvider", () => ({
  useAuth: () => ({ enablePush: mockEnablePush }),
}));
jest.mock("../features/api/accountClient", () => ({
  loadAccount: (...args: unknown[]) => mockLoadAccount(...args),
}));
const mockEnablePush = jest.fn();
const mockLoadAccount = jest.fn();
const api = jest.requireMock("../features/api/productAlertClient") as {
  loadEligibleAlertStores: jest.Mock;
  createProductAlert: jest.Mock;
};

describe("AlertCreationContainer", () => {
  beforeEach(() => {
    jest.resetAllMocks();
    delete process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED;
  });
  afterEach(() => {
    delete process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED;
  });
  it("requests push registration before creating an alert", async () => {
    process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED = "true";
    api.loadEligibleAlertStores.mockResolvedValue([]);
    mockEnablePush.mockResolvedValue("permission_denied");
    const screen = await render(
      <AlertCreationContainer
        productId="product"
        productName="Product"
        onCreated={jest.fn()}
      />,
    );
    await screen.findByRole("button", { name: "Create alert" });
    await fireEvent.press(screen.getByRole("button", { name: "Create alert" }));
    expect(
      await screen.findByText(
        "Allow notifications for QuickCop in Android settings to receive this alert.",
      ),
    ).toBeTruthy();
    expect(mockEnablePush).toHaveBeenCalledWith(true);
    expect(api.createProductAlert).not.toHaveBeenCalled();
  });
  it("requires the corresponding account push preference before saving", async () => {
    process.env.EXPO_PUBLIC_PUSH_REGISTRATION_ENABLED = "true";
    api.loadEligibleAlertStores.mockResolvedValue([]);
    mockEnablePush.mockResolvedValue("registered");
    mockLoadAccount.mockResolvedValue({
      ok: true,
      data: {
        notificationPreferences: {
          priceChange: { push: false },
          restock: { push: true },
        },
      },
    });
    const screen = await render(
      <AlertCreationContainer
        productId="product"
        productName="Product"
        onCreated={jest.fn()}
      />,
    );
    await screen.findByRole("button", { name: "Create alert" });
    await fireEvent.press(screen.getByRole("button", { name: "Create alert" }));
    expect(
      await screen.findByText(
        "Enable push notifications for this alert type in your account settings first.",
      ),
    ).toBeTruthy();
    expect(api.createProductAlert).not.toHaveBeenCalled();
  });
  it("loads eligible stores for the selected product", async () => {
    api.loadEligibleAlertStores.mockResolvedValue([
      { id: "a", name: "Eligible store" },
    ]);
    const screen = await render(
      <AlertCreationContainer
        productId="product"
        productName="Product"
        onCreated={jest.fn()}
      />,
    );
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Create alert" })).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole("radio", { name: "Back in stock" }));
    await fireEvent(
      screen.getByLabelText("Any eligible store"),
      "valueChange",
      false,
    );
    expect(screen.getByText("Eligible store")).toBeTruthy();
    expect(api.loadEligibleAlertStores).toHaveBeenCalledWith("product");
  });
  it("offers retry when store lookup fails", async () => {
    api.loadEligibleAlertStores
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce([]);
    const screen = await render(
      <AlertCreationContainer
        productId="product"
        productName="Product"
        onCreated={jest.fn()}
      />,
    );
    await waitFor(() =>
      expect(
        screen.getByText("Unable to load eligible stores. Try again."),
      ).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Create alert" })).toBeTruthy(),
    );
  });
});
