import { listWatchedItems } from "../features/api/watchedItemsClient";

jest.mock("../lib/apiConfig", () => ({
  readWebScraperUrl: () => "https://scraper.example",
}));

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

it("reports a scraper timeout even when fetch gives a generic abort error", async () => {
  jest.useFakeTimers();
  jest.spyOn(global, "fetch").mockImplementation(
    (_, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new Error("signal is aborted without reason"));
        });
      }),
  );

  const result = listWatchedItems(
    "session-token",
    new AbortController().signal,
  );
  await Promise.all([
    expect(result).rejects.toThrow(
      "The scraper API took too long to respond. Try again.",
    ),
    jest.advanceTimersByTimeAsync(15_000),
  ]);
});

it("keeps account-switch cancellation separate from connection errors", async () => {
  const controller = new AbortController();
  const aborted = new TypeError("signal is aborted without reason");
  jest.spyOn(global, "fetch").mockImplementation(
    (_, init) =>
      new Promise((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(aborted));
      }),
  );

  const result = listWatchedItems("session-token", controller.signal);
  controller.abort();
  await expect(result).rejects.toBe(aborted);
});

it("reports when the scraper API cannot be reached", async () => {
  jest
    .spyOn(global, "fetch")
    .mockRejectedValue(new TypeError("Failed to fetch"));

  await expect(
    listWatchedItems("session-token", new AbortController().signal),
  ).rejects.toThrow("Could not reach the scraper API.");
});
