import { useEffect } from "react";
import { ThemeProvider, useTheme } from "../features/settings/ThemeProvider";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { ScrollView } from "react-native";

import { AccountSaveError } from "../features/api/accountClient";
import { AccountInfoScreen } from "../features/account/AccountInfoScreen";
import type {
  AccountInfo,
  AccountProfileChanges,
} from "../features/account/types";

jest.mock("../features/api/accountClient", () => {
  class AccountSaveError extends Error {}
  return {
    AccountSaveError,
    loadAccount: jest.fn(),
    saveAccount: jest.fn(),
  };
});

const account: AccountInfo = {
  email: "shopper@example.com",
  notificationPreferences: {
    priceChange: { email: false, push: false },
    restock: { email: false, push: false },
  },
  pendingEmail: null,
  phone: null,
  pushAvailability: "unavailable",
  username: "quickcop_user",
  verifiedEmail: "shopper@example.com",
};

describe("AccountInfoScreen", () => {
  it("uses the selected light theme for the account surface and fields", async () => {
    function LightAccount() {
      const { setPreference } = useTheme();
      useEffect(() => setPreference("light"), [setPreference]);
      return (
        <AccountInfoScreen
          account={account}
          onSave={jest.fn()}
          onSavePreference={jest.fn()}
        />
      );
    }

    const screen = await render(
      <ThemeProvider>
        <LightAccount />
      </ThemeProvider>,
    );

    expect(screen.getByText("Account info").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: "#142018" })]),
    );
    expect(screen.getByLabelText("Username").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ color: "#142018" })]),
    );
  });

  it("scrolls to Alert preferences when opened from Notifications", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    try {
      const screen = await render(
        <AccountInfoScreen
          account={account}
          onSave={jest.fn()}
          onSavePreference={jest.fn()}
          openAlertPreferences
        />,
      );
      await fireEvent(
        screen.getByRole("header", { name: "Alert preferences" }),
        "layout",
        {
          nativeEvent: { layout: { x: 0, y: 400, width: 300, height: 30 } },
        },
      );
      await waitFor(() =>
        expect(scrollTo).toHaveBeenCalledWith({ y: 400, animated: false }),
      );
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("saves editable account details and independent alert preferences", async () => {
    const onSave = jest
      .fn<Promise<void>, [AccountProfileChanges]>()
      .mockResolvedValue();
    const onSavePreference = jest.fn().mockResolvedValue(undefined);
    const screen = await render(
      <AccountInfoScreen
        account={account}
        onSave={onSave}
        onSavePreference={onSavePreference}
      />,
    );

    expect(screen.getByDisplayValue("quickcop_user")).toBeTruthy();
    expect(
      screen.getByText("Monitoring continues even when every alert is off."),
    ).toBeTruthy();
    expect(
      screen.getByText("Push notifications are unavailable on this device."),
    ).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Username"), "new_name");
    await fireEvent.changeText(
      screen.getByLabelText("Phone number (optional)"),
      "+14155550100",
    );
    await fireEvent(
      screen.getByLabelText("Restock push alerts"),
      "valueChange",
      true,
    );
    await fireEvent(
      screen.getByLabelText("Price-change email alerts"),
      "valueChange",
      true,
    );
    expect(onSavePreference.mock.calls).toEqual([
      ["restock", "push", true],
      ["priceChange", "email", true],
    ]);
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    await fireEvent(screen.getByLabelText("Username"), "blur");
    const phone = screen.getByLabelText("Phone number (optional)");
    await fireEvent(phone, "submitEditing", {
      nativeEvent: { text: "+14155550100" },
    });
    await fireEvent(phone, "blur");
    expect(onSave.mock.calls).toEqual([
      [{ username: "new_name" }],
      [{ phone: "+14155550100" }],
    ]);
  });

  it("requires a username and a valid email before saving", async () => {
    const screen = await render(
      <AccountInfoScreen
        account={account}
        onSave={jest.fn()}
        onSavePreference={jest.fn()}
      />,
    );

    await fireEvent.changeText(screen.getByLabelText("Username"), " ");
    await fireEvent.changeText(screen.getByLabelText("Email"), "not-an-email");
    await fireEvent(screen.getByLabelText("Username"), "blur");
    await fireEvent(screen.getByLabelText("Email"), "blur");

    expect(screen.getByText("Enter a username.")).toBeTruthy();
    expect(screen.getByText("Enter a valid email address.")).toBeTruthy();
  });

  it("renders safe defaults when the server omits a preference group", async () => {
    const incompleteAccount = {
      ...account,
      notificationPreferences: { priceChange: { email: true, push: true } },
    } as AccountInfo;
    const screen = await render(
      <AccountInfoScreen
        account={incompleteAccount}
        onSave={jest.fn()}
        onSavePreference={jest.fn()}
      />,
    );

    expect(screen.getByLabelText("Restock push alerts").props.value).toBe(
      false,
    );
    expect(screen.getByLabelText("Price-change push alerts").props.value).toBe(
      true,
    );
  });

  it("shows the message from a failed save", async () => {
    const onSave = jest
      .fn<Promise<void>, [AccountProfileChanges]>()
      .mockRejectedValue(new AccountSaveError("That username is taken."));
    const screen = await render(
      <AccountInfoScreen
        account={account}
        onSave={onSave}
        onSavePreference={jest.fn()}
      />,
    );

    await fireEvent.changeText(screen.getByLabelText("Username"), "taken_name");
    await fireEvent(screen.getByLabelText("Username"), "blur");

    expect(await screen.findByText("That username is taken.")).toBeTruthy();
  });
});
