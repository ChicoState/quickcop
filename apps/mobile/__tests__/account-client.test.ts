const mockSupabase = {
  auth: { getSession: jest.fn(), getUser: jest.fn() },
};

jest.mock("../lib/supabase", () => ({
  supabase: mockSupabase,
}));
jest.mock("../lib/apiConfig", () => ({
  readApiUrl: jest.fn(() => "https://api.quickcop.example"),
}));

const { loadAccount } =
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require("../features/api/accountClient") as typeof import("../features/api/accountClient");

describe("account client", () => {
  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_URL = "https://api.quickcop.example";
    mockSupabase.auth.getSession.mockReset();
    mockSupabase.auth.getUser.mockReset();
    jest.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
    } as Response);
  });

  afterEach(() => jest.restoreAllMocks());

  it("loads account data with the current Supabase access token", async () => {
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: "token" } },
    });
    mockSupabase.auth.getUser.mockResolvedValue({
      data: { user: { email: "shopper@example.com", new_email: null } },
      error: null,
    });
    (globalThis.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        profile: { username: "shopper", displayName: null, phone: null },
        notificationPreferences: {
          restock: { push: true, email: false },
          priceChange: { push: false, email: true },
        },
      }),
    });

    const result = await loadAccount();

    await expect(Promise.resolve(result)).resolves.toEqual({
      ok: true,
      data: expect.objectContaining({ username: "shopper" }),
    });
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "https://api.quickcop.example/account",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: "Bearer token" }),
      }),
    );
  });

  it("reports an API connection failure without hiding it as account data", async () => {
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: "token" } },
    });
    (globalThis.fetch as jest.Mock).mockRejectedValue(new Error("offline"));

    await expect(loadAccount()).resolves.toEqual({
      ok: false,
      failure: { kind: "network" },
    });
    expect(mockSupabase.auth.getUser).not.toHaveBeenCalled();
  });

  it("preserves the session when the API returns 401 but Supabase still validates it", async () => {
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: "token" } },
    });
    mockSupabase.auth.getUser.mockResolvedValue({
      data: { user: { id: "user-123" } },
      error: null,
    });
    (globalThis.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 401,
    });

    await expect(loadAccount()).resolves.toEqual({
      ok: false,
      failure: { kind: "unknown" },
    });
    expect(mockSupabase.auth.getUser).toHaveBeenCalledTimes(1);
  });

  it("reports unauthorized only after Supabase independently rejects the session", async () => {
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: "token" } },
    });
    mockSupabase.auth.getUser.mockResolvedValue({
      data: { user: null },
      error: Object.assign(new Error("invalid token"), { status: 401 }),
    });
    (globalThis.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 401,
    });

    await expect(loadAccount()).resolves.toEqual({
      ok: false,
      failure: { kind: "unauthorized" },
    });
  });

  it("preserves the session when Supabase validation fails for a non-auth reason", async () => {
    mockSupabase.auth.getSession.mockResolvedValue({
      data: { session: { access_token: "token" } },
    });
    mockSupabase.auth.getUser.mockResolvedValue({
      data: { user: null },
      error: new Error("provider unavailable"),
    });
    (globalThis.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      status: 401,
    });

    await expect(loadAccount()).resolves.toEqual({
      ok: false,
      failure: { kind: "network" },
    });
  });
});
