import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { AlertCreationForm } from "../features/product-alerts/AlertCreationForm";

describe("AlertCreationForm", () => {
  afterEach(() => jest.restoreAllMocks());

  it("explains when notification permission is denied", async () => {
    const screen = await render(
      <AlertCreationForm
        productId="product"
        productName="Product"
        stores={[]}
        onSubmit={jest.fn().mockResolvedValue("push_permission_denied")}
        onCreated={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Create alert" }));
    expect(
      await screen.findByText(
        "Allow notifications for QuickCop in Android settings to receive this alert.",
      ),
    ).toBeTruthy();
  });

  it("creates a price alert for push without offering unfinished delivery channels", async () => {
    const onSubmit = jest.fn().mockResolvedValue("created");
    const onCreated = jest.fn();
    const screen = await render(
      <AlertCreationForm
        productId="product"
        productName="Product"
        stores={[]}
        onSubmit={onSubmit}
        onCreated={onCreated}
      />,
    );
    await fireEvent.changeText(
      screen.getByLabelText("Minimum price drop percentage"),
      "25",
    );
    expect(screen.queryByLabelText("Email")).toBeNull();
    expect(screen.queryByLabelText("SMS")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Create alert" }));
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        type: "price",
        productId: "product",
        thresholdPercent: 25,
        channels: ["push"],
      }),
    );
    expect(onCreated).toHaveBeenCalled();
  });

  it("requires a store when choosing specific stores", async () => {
    const onSubmit = jest.fn();
    const screen = await render(
      <AlertCreationForm
        productId="product"
        productName="Product"
        stores={[{ id: "store", name: "Store" }]}
        onSubmit={onSubmit}
        onCreated={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByRole("radio", { name: "Back in stock" }));
    await fireEvent(
      screen.getByLabelText("Any eligible store"),
      "valueChange",
      false,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Create alert" }));
    expect(screen.getByText("Choose at least one store.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("asks for confirmation before creating an already-in-stock alert", async () => {
    const onSubmit = jest
      .fn()
      .mockResolvedValueOnce("confirmation_required")
      .mockResolvedValueOnce("created");
    const alert = jest
      .spyOn(Alert, "alert")
      .mockImplementation(() => undefined);
    const onCreated = jest.fn();
    const screen = await render(
      <AlertCreationForm
        productId="product"
        productName="Product"
        stores={[]}
        onSubmit={onSubmit}
        onCreated={onCreated}
      />,
    );
    await fireEvent.press(screen.getByRole("radio", { name: "Back in stock" }));
    await fireEvent.press(screen.getByRole("button", { name: "Create alert" }));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.calls[0][2];
    await act(async () => {
      buttons?.find((button) => button.text === "Create alert")?.onPress?.();
    });
    await waitFor(() =>
      expect(onSubmit).toHaveBeenLastCalledWith({
        type: "restock",
        productId: "product",
        channels: ["push"],
        confirmInStock: true,
      }),
    );
    expect(onCreated).toHaveBeenCalled();
  });
});
