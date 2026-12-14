import { fireEvent, render, waitFor } from "@testing-library/react-native";

import AccountRoute from "../app/(protected)/account";
import { AccountInfoContainer } from "../features/account/AccountInfoContainer";
import { AuthenticatedHeader } from "../features/navigation/AuthenticatedHeader";
import type { AccountInfo } from "../features/account/types";
import {
  AccountSaveError,
  loadAccount,
  saveAccount,
  saveNotificationPreference,
} from "../features/api/accountClient";

const mockReplace = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useRouter: () => ({ replace: mockReplace }),
}));
jest.mock("../features/auth/AuthProvider", () => ({
  useAuth: () => ({ logout: jest.fn() }),
}));

jest.mock("../features/api/accountClient", () => {
  class AccountSaveError extends Error {}
  return {
    AccountSaveError,
    loadAccount: jest.fn(),
    saveAccount: jest.fn(),
    saveNotificationPreference: jest.fn(),
  };
});

const mockedLoad = loadAccount as jest.MockedFunction<typeof loadAccount>;
const mockedSave = saveAccount as jest.MockedFunction<typeof saveAccount>;
const mockedSavePreference = jest.mocked(saveNotificationPreference);

const loaded: Omit<AccountInfo, "pushAvailability"> = {
  email: "shopper@example.com",
  notificationPreferences: {
    priceChange: { email: true, push: true },
    restock: { email: true, push: true },
  },
  pendingEmail: null,
  phone: null,
  username: "quickcop_user",
  verifiedEmail: "shopper@example.com",
};

async function renderContainer(onUnauthorized = jest.fn()) {
  const screen = await render(
    <AccountInfoContainer onUnauthorized={onUnauthorized} />,
  );
  return { screen, onUnauthorized };
}

describe("AccountInfoContainer", () => {
  beforeEach(() => {
    mockedLoad.mockReset();
    mockedSave.mockReset();
    mockedSavePreference.mockReset();
  });

  it("shows a loading indicator while the account loads", async () => {
    mockedLoad.mockReturnValue(new Promise(() => {}));
    const { screen } = await renderContainer();

    expect(screen.getByLabelText("Loading account")).toBeTruthy();
  });

  it("opens the QuickCop menu on the Account route", async () => {
    mockedLoad.mockResolvedValue({ ok: true, data: loaded });
    const screen = await render(<AccountRoute />);

    expect(await screen.findByDisplayValue("quickcop_user")).toBeTruthy();
    expect(screen.getByDisplayValue("shopper@example.com")).toBeTruthy();
    expect(screen.getByText("QuickCop")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open menu" }));
    await fireEvent.press(screen.getByRole("button", { name: "Settings" }));
    expect(mockReplace).toHaveBeenCalledWith("/settings");
  });

  it("keeps the QuickCop menu available when loading fails", async () => {
    mockedLoad.mockResolvedValue({ ok: false, failure: { kind: "network" } });
    const replace = jest.fn();
    const screen = await render(
      <AccountInfoContainer
        onUnauthorized={jest.fn()}
        header={<AuthenticatedHeader navigation={{ replace }} />}
      />,
    );
    await screen.findByText(
      "Unable to connect to the account service. Make sure the NestJS backend is running, then try again.",
    );
    expect(screen.getByText("QuickCop")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Open menu" }));
    await fireEvent.press(screen.getByRole("button", { name: "Settings" }));
    expect(replace).toHaveBeenCalledWith("/settings");
  });

  it("saves changes and shows a success message", async () => {
    mockedLoad.mockResolvedValue({ ok: true, data: loaded });
    mockedSave.mockResolvedValue();
    const { screen } = await renderContainer();

    await screen.findByDisplayValue("quickcop_user");
    await fireEvent.changeText(screen.getByLabelText("Username"), "new_name");
    await fireEvent(screen.getByLabelText("Username"), "blur");

    await waitFor(() => {
      expect(mockedSave).toHaveBeenCalledWith(
        expect.objectContaining({ username: "new_name" }),
      );
    });
    expect(await screen.findByText("Changes saved.")).toBeTruthy();
    expect(mockedSavePreference).not.toHaveBeenCalled();
  });

  it("saves a toggle on its own and preserves unsaved profile input", async () => {
    mockedLoad.mockResolvedValue({ ok: true, data: loaded });
    mockedSavePreference.mockResolvedValue();
    const { screen } = await renderContainer();
    await screen.findByDisplayValue("quickcop_user");
    await fireEvent.changeText(screen.getByLabelText("Username"), "draft_name");
    await fireEvent(
      screen.getByLabelText("Restock push alerts"),
      "valueChange",
      false,
    );

    expect(mockedSavePreference).toHaveBeenCalledWith("restock", "push", false);
    expect(screen.getByLabelText("Restock push alerts").props.value).toBe(
      false,
    );
    expect(screen.getByDisplayValue("draft_name")).toBeTruthy();
    expect(mockedSave).not.toHaveBeenCalled();
  });

  it("restores the last saved value if a preference fails", async () => {
    mockedLoad.mockResolvedValue({ ok: true, data: loaded });
    mockedSavePreference.mockRejectedValueOnce(new Error("offline"));
    mockedSavePreference.mockResolvedValueOnce();
    const { screen } = await renderContainer();
    await screen.findByDisplayValue("quickcop_user");
    await fireEvent(
      screen.getByLabelText("Restock push alerts"),
      "valueChange",
      false,
    );
    await fireEvent(
      screen.getByLabelText("Restock email alerts"),
      "valueChange",
      false,
    );

    expect(
      await screen.findByText("Couldn’t save Restock push alerts. Try again."),
    ).toBeTruthy();
    expect(screen.getByLabelText("Restock push alerts").props.value).toBe(true);
    expect(screen.getByLabelText("Restock email alerts").props.value).toBe(
      false,
    );
  });

  it("shows an offline message and recovers on retry", async () => {
    mockedLoad
      .mockResolvedValueOnce({ ok: false, failure: { kind: "network" } })
      .mockResolvedValueOnce({ ok: true, data: loaded });
    const { screen } = await renderContainer();

    expect(
      await screen.findByText(
        "Unable to connect to the account service. Make sure the NestJS backend is running, then try again.",
      ),
    ).toBeTruthy();

    await fireEvent.press(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByDisplayValue("quickcop_user")).toBeTruthy();
    expect(mockedLoad).toHaveBeenCalledTimes(2);
  });

  it("explains when the API URL is not configured", async () => {
    mockedLoad.mockResolvedValue({
      ok: false,
      failure: { kind: "configuration" },
    });
    const { screen } = await renderContainer();

    expect(
      await screen.findByText(
        "The account service is not configured. Set EXPO_PUBLIC_API_URL and restart Expo.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("shows a retryable error when loading rejects", async () => {
    mockedLoad.mockRejectedValue(new Error("request failed"));
    const { screen } = await renderContainer();

    expect(
      await screen.findByText(
        "Unable to connect to the account service. Make sure the NestJS backend is running, then try again.",
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Retry" })).toBeTruthy();
  });

  it("uses the device push capability result", async () => {
    mockedLoad.mockResolvedValue({ ok: true, data: loaded });
    const screen = await render(
      <AccountInfoContainer
        getPushAvailability={async () => "unavailable"}
        onUnauthorized={jest.fn()}
      />,
    );

    expect(
      await screen.findByText(
        "Push notifications are unavailable on this device.",
      ),
    ).toBeTruthy();
  });

  it("shows the conflict message when the username is taken", async () => {
    mockedLoad.mockResolvedValue({ ok: true, data: loaded });
    mockedSave.mockRejectedValue(
      new AccountSaveError("That username is taken."),
    );
    const { screen } = await renderContainer();

    await screen.findByDisplayValue("quickcop_user");
    await fireEvent.changeText(screen.getByLabelText("Username"), "taken_name");
    await fireEvent(screen.getByLabelText("Username"), "blur");

    expect(await screen.findByText("That username is taken.")).toBeTruthy();
  });

  it("calls onUnauthorized when the session is invalid", async () => {
    mockedLoad.mockResolvedValue({
      ok: false,
      failure: { kind: "unauthorized" },
    });
    const { onUnauthorized } = await renderContainer();

    await waitFor(() => {
      expect(onUnauthorized).toHaveBeenCalledTimes(1);
    });
  });

  it("does not log out for an API failure that is not confirmed as invalid", async () => {
    mockedLoad.mockResolvedValue({
      ok: false,
      failure: { kind: "unknown" },
    });
    const { onUnauthorized, screen } = await renderContainer();

    expect(
      await screen.findByText(
        "The account service returned an error. Try again.",
      ),
    ).toBeTruthy();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("tells the user to confirm a changed email address", async () => {
    mockedLoad.mockResolvedValue({ ok: true, data: loaded });
    mockedSave.mockResolvedValue();
    const { screen } = await renderContainer();

    await screen.findByDisplayValue("quickcop_user");
    await fireEvent.changeText(
      screen.getByLabelText("Email"),
      "new@example.com",
    );
    await fireEvent(screen.getByLabelText("Email"), "blur");

    await waitFor(() => {
      expect(mockedSave).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "new@example.com",
        }),
      );
    });
    expect(
      await screen.findByText(
        "Saved. Check your email to confirm the new address.",
      ),
    ).toBeTruthy();
  });
});
