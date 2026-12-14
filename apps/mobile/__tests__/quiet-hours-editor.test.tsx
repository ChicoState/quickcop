import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { QuietHoursEditor } from "../features/product-alerts/QuietHoursEditor";

const initial = {
  timeZone: "UTC",
  pushStartMinute: null,
  pushEndMinute: null,
  emailStartMinute: null,
  emailEndMinute: null,
  smsStartMinute: null,
  smsEndMinute: null,
};

describe("QuietHoursEditor", () => {
  it("saves push quiet hours without changing existing email or SMS settings", async () => {
    const onSave = jest.fn().mockResolvedValue(true);
    const screen = await render(
      <QuietHoursEditor
        initial={{ ...initial, smsStartMinute: 1290, smsEndMinute: 420 }}
        onSave={onSave}
      />,
    );
    await fireEvent.changeText(
      screen.getByLabelText("Time zone"),
      "America/Los_Angeles",
    );
    await fireEvent(
      screen.getByLabelText("Push notifications quiet hours"),
      "valueChange",
      true,
    );
    expect(screen.queryByLabelText("SMS quiet hours")).toBeNull();
    expect(screen.queryByLabelText("Email quiet hours")).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: "Save quiet hours" }),
    );
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith({
        timeZone: "America/Los_Angeles",
        pushStartMinute: 1320,
        pushEndMinute: 420,
        emailStartMinute: null,
        emailEndMinute: null,
        smsStartMinute: 1290,
        smsEndMinute: 420,
      }),
    );
    expect(screen.getByText("Quiet hours saved.")).toBeTruthy();
  });
  it("rejects invalid time zones and equal start/end times", async () => {
    const onSave = jest.fn();
    const screen = await render(
      <QuietHoursEditor initial={initial} onSave={onSave} />,
    );
    await fireEvent.changeText(
      screen.getByLabelText("Time zone"),
      "invalid-zone",
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Save quiet hours" }),
    );
    expect(
      screen.getByText("Enter a valid time zone, such as America/Los_Angeles."),
    ).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Time zone"), "UTC");
    await fireEvent(
      screen.getByLabelText("Push notifications quiet hours"),
      "valueChange",
      true,
    );
    await fireEvent.changeText(
      screen.getByLabelText("Push notifications end time"),
      "22:00",
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Save quiet hours" }),
    );
    expect(
      screen.getByText(
        "Enter different Push notifications start and end times in 24-hour HH:MM format.",
      ),
    ).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
  });
});
