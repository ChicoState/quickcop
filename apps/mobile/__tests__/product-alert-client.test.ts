import {
  createProductAlert,
  loadEligibleAlertStores,
  loadQuietHours,
  saveQuietHours,
} from "../features/api/productAlertClient";

jest.mock("../lib/supabase", () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));
const mockGetSession = jest.requireMock("../lib/supabase").supabase.auth
  .getSession as jest.Mock;

describe("product alert client", () => {
  beforeEach(() => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "token" } },
    });
    global.fetch = jest.fn();
    process.env.EXPO_PUBLIC_API_URL = "https://api.example.com";
  });
  it("loads eligible stores using the authenticated session", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => [{ id: "a", name: "Store" }],
    });
    await expect(loadEligibleAlertStores("product")).resolves.toEqual([
      { id: "a", name: "Store" },
    ]);
    expect(global.fetch).toHaveBeenCalledWith(
      "https://api.example.com/product-alerts/product/stores",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer token" }),
      }),
    );
  });
  it("handles an already-in-stock response as a confirmation request", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 409 });
    await expect(
      createProductAlert({
        type: "restock",
        productId: "p",
        channels: ["push"],
        confirmInStock: false,
      }),
    ).resolves.toBe("confirmation_required");
  });

  it("rejects malformed quiet-hour data and sends settings through the authenticated API", async () => {
    (global.fetch as jest.Mock)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ timeZone: "UTC" }),
      })
      .mockResolvedValueOnce({ ok: true });
    await expect(loadQuietHours()).resolves.toBeNull();
    const settings = {
      timeZone: "UTC",
      pushStartMinute: 1320,
      pushEndMinute: 420,
      emailStartMinute: null,
      emailEndMinute: null,
      smsStartMinute: null,
      smsEndMinute: null,
    };
    await expect(saveQuietHours(settings)).resolves.toBe(true);
    expect(global.fetch).toHaveBeenLastCalledWith(
      "https://api.example.com/product-alerts/preferences/quiet-hours",
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify(settings),
      }),
    );
  });

  it("rejects an incomplete quiet-hour range from the server", async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        timeZone: "UTC",
        pushStartMinute: 1200,
        pushEndMinute: null,
        emailStartMinute: null,
        emailEndMinute: null,
        smsStartMinute: null,
        smsEndMinute: null,
      }),
    });
    await expect(loadQuietHours()).resolves.toBeNull();
  });
});

describe("saved product alerts", () => {
  it("loads owned alerts and deletes an alert with the session", async () => {
    mockGetSession.mockResolvedValue({
      data: { session: { access_token: "token" } },
    });
    process.env.EXPO_PUBLIC_API_URL = "https://api.example.com";
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => [
          {
            id: "a",
            product_id: "p",
            alert_type: "price_drop",
            enabled: true,
            threshold_percent: 20,
            baseline_minor: 10000,
            channels: ["push"],
            created_at: "2026-01-01",
            products: { name: "Shoes" },
          },
        ],
      })
      .mockResolvedValueOnce({ ok: true });
    const {
      loadProductAlerts,
      deleteProductAlert,
    } = require("../features/api/productAlertClient");
    expect(await loadProductAlerts()).toEqual([
      expect.objectContaining({ id: "a", name: "Shoes", type: "price_drop" }),
    ]);
    expect(await deleteProductAlert("a")).toBe(true);
    expect(global.fetch).toHaveBeenLastCalledWith(
      "https://api.example.com/product-alerts/a",
      expect.objectContaining({ method: "DELETE" }),
    );
  });
});

it("loads an authenticated saved-alert page using its cursor", async () => {
  mockGetSession.mockResolvedValue({
    data: { session: { access_token: "token" } },
  });
  process.env.EXPO_PUBLIC_API_URL = "https://api.example.com";
  global.fetch = jest
    .fn()
    .mockResolvedValue({
      ok: true,
      json: async () => ({
        items: [
          {
            id: "b",
            product_id: "p",
            alert_type: "price_drop",
            enabled: true,
            threshold_percent: 20,
            baseline_minor: 10000,
            channels: ["push"],
            products: { name: "Shoes" },
          },
        ],
        nextCursor: null,
      }),
    });
  const {
    loadProductAlertsPage,
  } = require("../features/api/productAlertClient");
  expect(await loadProductAlertsPage("cursor")).toEqual({
    items: [expect.objectContaining({ id: "b", name: "Shoes" })],
    nextCursor: null,
  });
  expect(global.fetch).toHaveBeenCalledWith(
    "https://api.example.com/product-alerts/page?after=cursor",
    expect.anything(),
  );
});
