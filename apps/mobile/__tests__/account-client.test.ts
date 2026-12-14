import { waitFor } from "@testing-library/react-native";

import {
  loadAccount,
  saveAccount,
  saveNotificationPreference,
} from "../features/api/accountClient";

jest.mock("../lib/supabase", () => ({
  supabase: {
    auth: { getSession: jest.fn(), getUser: jest.fn(), updateUser: jest.fn() },
  },
}));

const { getSession, getUser, updateUser } =
  jest.requireMock("../lib/supabase").supabase.auth;
const fetchMock = jest.fn();
const originalFetch = global.fetch;
const session = { access_token: "token", user: { id: "shopper" } };

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock;
  process.env.EXPO_PUBLIC_API_URL = "https://api.example.com";
  getSession.mockResolvedValue({
    data: { session },
  });
  getUser.mockReset().mockResolvedValue({
    data: { user: { email: "shopper@example.com" } },
  });
  updateUser.mockClear().mockResolvedValue({ error: null });
});

afterEach(() => {
  global.fetch = originalFetch;
  jest.useRealTimers();
});

function response(data: unknown) {
  return { ok: true, json: async () => data };
}

function account(
  notificationPreferencesRevision = "revision-0",
  restockPush = false,
) {
  return response({
    profile: { username: "shopper", phone: null },
    notificationPreferencesRevision,
    notificationPreferences: { restock: { push: restockPush } },
  });
}

it("persists the latest choice for each channel and reloads the saved values", async () => {
  const saved = {
    restock: { push: false, email: false },
    priceChange: { push: false, email: false },
  };
  let revision = 0;
  let finishFirst!: () => void;
  fetchMock.mockImplementation(async (_url, request) => {
    if (request.method !== "PATCH") {
      return response({
        profile: { username: "shopper", phone: null },
        notificationPreferences: saved,
        notificationPreferencesRevision: `revision-${revision}`,
      });
    }
    const { restock, expectedRevision } = JSON.parse(request.body);
    if (restock.push === true && !finishFirst) {
      await new Promise<void>((resolve) => {
        finishFirst = resolve;
      });
    }
    if (expectedRevision !== `revision-${revision}`)
      return { ok: false, status: 409 };
    Object.assign(saved.restock, restock);
    revision += 1;
    return response(saved);
  });

  const first = saveNotificationPreference("restock", "push", true);
  const latest = saveNotificationPreference("restock", "push", false);
  const independent = saveNotificationPreference("restock", "email", true);
  const reopened = loadAccount();
  await independent;
  await waitFor(() => expect(finishFirst).toBeDefined());
  expect(
    fetchMock.mock.calls
      .filter(([, request]) => request.method === "PATCH")
      .map(([, request]) => JSON.parse(request.body).restock),
  ).toEqual([{ push: true }, { email: true }]);

  finishFirst();
  await Promise.all([first, latest]);
  expect(fetchMock).toHaveBeenCalledWith(
    "https://api.example.com/account/notification-preferences",
    expect.objectContaining({
      body: '{"restock":{"push":false},"expectedRevision":"revision-2"}',
    }),
  );
  await expect(reopened).resolves.toMatchObject({
    ok: true,
    data: { notificationPreferences: saved },
  });
  expect(saved.restock).toEqual({ push: false, email: true });
});

it("keeps the newest choice when the timed-out request reaches the server last", async () => {
  jest.useFakeTimers();
  let push = false;
  let revision = 0;
  let finishDelayed!: () => void;
  let delayedStatus: number | undefined;
  fetchMock.mockImplementation(async (_url, request) => {
    if (request.method !== "PATCH")
      return account(`revision-${revision}`, push);
    const { restock, expectedRevision } = JSON.parse(request.body);
    if (restock.push)
      await new Promise<void>((resolve) => {
        finishDelayed = resolve;
      });
    if (expectedRevision !== `revision-${revision}`) {
      if (restock.push) delayedStatus = 409;
      return { ok: false, status: 409 };
    }
    push = restock.push;
    revision += 1;
    return response({});
  });

  const earlier = saveNotificationPreference("restock", "push", true);
  const timedOut = expect(earlier).rejects.toThrow("Could not save");
  const latest = saveNotificationPreference("restock", "push", false);
  await jest.advanceTimersByTimeAsync(10_000);
  await timedOut;
  await latest;

  finishDelayed();
  await jest.advanceTimersByTimeAsync(0);
  expect(delayedStatus).toBe(409);
  expect(push).toBe(false);
});

it("discards the unused PATCH body and still reloads Account Info", async () => {
  const json = jest.fn(() => new Promise(() => {}));
  fetchMock.mockImplementation(async (_url, request) =>
    request.method === "PATCH" ? { ok: true, json } : account(),
  );

  await saveNotificationPreference("restock", "push", true);
  await expect(loadAccount()).resolves.toMatchObject({ ok: true });
  expect(json).not.toHaveBeenCalled();
});

it("keeps tap order even when the newer session lookup finishes first", async () => {
  let resolveSession!: (value: { data: { session: typeof session } }) => void;
  getSession.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveSession = resolve;
    }),
  );
  fetchMock.mockImplementation(async (_url, request) =>
    request.method === "PATCH" ? response({}) : account(),
  );

  const first = saveNotificationPreference("restock", "push", true);
  const latest = saveNotificationPreference("restock", "push", false);
  await Promise.resolve();
  resolveSession({ data: { session } });
  await Promise.all([first, latest]);

  const writes = fetchMock.mock.calls.filter(
    ([, request]) => request.method === "PATCH",
  );
  expect(
    writes.map(([, request]) => JSON.parse(request.body).restock.push),
  ).toEqual([true, false]);
});

it("bounds how long Account Info waits for saves and skips another account's queue", async () => {
  jest.useFakeTimers();
  let finishSave!: () => void;
  fetchMock.mockImplementation(async (_url, request) => {
    if (request.method !== "PATCH") return account();
    await new Promise<void>((resolve) => {
      finishSave = resolve;
    });
    return response({});
  });

  const save = saveNotificationPreference("restock", "push", true);
  await jest.advanceTimersByTimeAsync(0);
  getSession.mockResolvedValueOnce({
    data: { session: { access_token: "other-token", user: { id: "other" } } },
  });
  await expect(loadAccount()).resolves.toMatchObject({ ok: true });

  const reopen = loadAccount();
  await jest.advanceTimersByTimeAsync(1_000);
  await expect(reopen).resolves.toMatchObject({ ok: true });
  finishSave();
  await save;
});

it("saves profile fields without rewriting delivery preferences", async () => {
  fetchMock.mockResolvedValue(response({ username: "updated" }));
  await saveAccount({
    username: "updated",
  });

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    "https://api.example.com/account/profile",
    expect.objectContaining({
      method: "PATCH",
      body: '{"username":"updated"}',
    }),
  );
  expect(updateUser).not.toHaveBeenCalled();
});

it("sends a changed email for verification without patching the profile", async () => {
  await saveAccount({ email: "updated@example.com" });
  expect(updateUser).toHaveBeenCalledWith({ email: "updated@example.com" });
  expect(fetchMock).not.toHaveBeenCalled();
});

it("loads account data with the current Supabase access token", async () => {
  getSession.mockResolvedValue({
    data: { session: session },
  });
  getUser.mockResolvedValue({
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
    "https://api.example.com/account",
    expect.objectContaining({
      headers: expect.objectContaining({ Authorization: "Bearer token" }),
    }),
  );
});

it("reports an API connection failure without hiding it as account data", async () => {
  getSession.mockResolvedValue({
    data: { session: session },
  });
  (globalThis.fetch as jest.Mock).mockRejectedValue(new Error("offline"));

  await expect(loadAccount()).resolves.toEqual({
    ok: false,
    failure: { kind: "network" },
  });
  expect(getUser).not.toHaveBeenCalled();
});

it("preserves the session when the API returns 401 but Supabase still validates it", async () => {
  getSession.mockResolvedValue({
    data: { session: session },
  });
  getUser.mockResolvedValue({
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
  expect(getUser).toHaveBeenCalledTimes(1);
});

it("reports unauthorized only after Supabase independently rejects the session", async () => {
  getSession.mockResolvedValue({
    data: { session: session },
  });
  getUser.mockResolvedValue({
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
  getSession.mockResolvedValue({
    data: { session: session },
  });
  getUser.mockResolvedValue({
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
