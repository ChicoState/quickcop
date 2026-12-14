import { afterEach, beforeEach, expect, it, jest } from "@jest/globals";

import { WatchedItemsController } from "../../apps/webScraper-api/src/watched-items/watched-items.controller";

const controller = new WatchedItemsController();
const account = { user: { id: "first-account" }, accessToken: "first-token" };
const secondAccount = {
  user: { id: "second-account" },
  accessToken: "second-token",
};
const item = {
  name: "Widget",
  store: "Store",
  sourceUrl: "https://store.example/widget",
  currentPrice: "$15.00",
  targetPrice: "$12.00",
};
const row = {
  id: "widget-id",
  name: "Widget",
  store: "Store",
  current_price: "$15.00",
  target_price: "$12.00",
  alert_enabled: true,
  image_url: null,
  source_url: item.sourceUrl,
  created_at: "2026-12-07T12:00:00Z",
};

beforeEach(() => {
  jest.replaceProperty(process, "env", {
    ...process.env,
    SUPABASE_URL: "https://project.supabase.co",
    SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

it("uses the verified caller when saving and listing watched products", async () => {
  const fetcher = jest.spyOn(globalThis, "fetch");
  fetcher.mockResolvedValueOnce(Response.json(row, { status: 201 }));
  fetcher.mockResolvedValueOnce(Response.json([row]));
  fetcher.mockResolvedValueOnce(Response.json([]));

  await expect(
    controller.save(account, { ...item, user_id: "second-account" }),
  ).resolves.toMatchObject({ id: row.id, name: item.name });
  await expect(controller.list(account)).resolves.toEqual([
    expect.objectContaining({
      id: row.id,
      name: item.name,
      sourceUrl: item.sourceUrl,
    }),
  ]);
  await expect(controller.list(secondAccount)).resolves.toEqual([]);

  const [[, save], [ownUrl, ownList], [otherUrl, otherList]] =
    fetcher.mock.calls;
  expect(JSON.parse(String(save?.body))).toMatchObject({
    user_id: "first-account",
    source_url: item.sourceUrl,
  });
  expect(new Headers(save?.headers).get("authorization")).toBe(
    "Bearer first-token",
  );
  expect(new URL(String(ownUrl)).searchParams.get("user_id")).toBe(
    "eq.first-account",
  );
  expect(new Headers(ownList?.headers).get("authorization")).toBe(
    "Bearer first-token",
  );
  expect(new URL(String(otherUrl)).searchParams.get("user_id")).toBe(
    "eq.second-account",
  );
  expect(new Headers(otherList?.headers).get("authorization")).toBe(
    "Bearer second-token",
  );
});

it("scopes alert changes and removals to the caller's account", async () => {
  const fetcher = jest
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => Response.json([]));

  await expect(
    controller.updateAlert(secondAccount, row.id, false),
  ).rejects.toMatchObject({ status: 404 });
  await expect(controller.remove(secondAccount, row.id)).rejects.toMatchObject({
    status: 404,
  });

  for (const [url, request] of fetcher.mock.calls) {
    const filter = new URL(String(url)).searchParams;
    expect(filter.get("id")).toBe("eq.widget-id");
    expect(filter.get("user_id")).toBe("eq.second-account");
    expect(new Headers(request?.headers).get("authorization")).toBe(
      "Bearer second-token",
    );
  }
});
