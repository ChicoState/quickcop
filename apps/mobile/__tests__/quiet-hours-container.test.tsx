import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { QuietHoursContainer } from "../features/product-alerts/QuietHoursContainer";

jest.mock("../features/api/productAlertClient", () => ({
  loadQuietHours: jest.fn(),
  saveQuietHours: jest.fn(),
}));
const api = jest.requireMock("../features/api/productAlertClient") as {
  loadQuietHours: jest.Mock;
  saveQuietHours: jest.Mock;
};
const settings = {
  timeZone: "UTC",
  pushStartMinute: null,
  pushEndMinute: null,
  emailStartMinute: null,
  emailEndMinute: null,
  smsStartMinute: null,
  smsEndMinute: null,
};

describe("QuietHoursContainer", () => {
  beforeEach(() => jest.resetAllMocks());
  it("loads the user's settings", async () => {
    api.loadQuietHours.mockResolvedValue(settings);
    const screen = await render(<QuietHoursContainer />);
    await waitFor(() =>
      expect(screen.getByLabelText("Time zone").props.value).toBe("UTC"),
    );
  });
  it("offers retry after a loading failure", async () => {
    api.loadQuietHours
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(settings);
    const screen = await render(<QuietHoursContainer />);
    await waitFor(() =>
      expect(
        screen.getByText("Unable to load quiet hours. Try again."),
      ).toBeTruthy(),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Time zone")).toBeTruthy(),
    );
  });
});
