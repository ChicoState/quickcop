import { requestProductPreview } from "../features/api/productPreviewClient";
import * as apiConfig from "../lib/apiConfig";

describe("requestProductPreview", () => {
  const originalFetch = global.fetch;
  const originalEnvironment = process.env;
  const readWebScraperUrl = apiConfig.readWebScraperUrl;

  beforeEach(() => {
    process.env = {
      ...originalEnvironment,
      NODE_ENV: "test",
      EXPO_PUBLIC_API_URL: "http://10.0.2.2:3000",
      EXPO_PUBLIC_WEB_SCRAPER_URL: "http://10.0.2.2:3001/",
    };
    // Expo's Jest preset inlines public env values before this test sets them.
    jest
      .spyOn(apiConfig, "readWebScraperUrl")
      .mockImplementation(() => readWebScraperUrl(process.env));
  });

  afterEach(() => {
    global.fetch = originalFetch;
    process.env = originalEnvironment;
    jest.restoreAllMocks();
  });

  it("posts to the scraper API and returns the product preview", async () => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          name: "Widget",
          priceCents: 1299,
          currency: "USD",
          sourceUrl: "https://store.example/widget",
          images: [],
        }),
        { status: 200 },
      ),
    );

    await expect(
      requestProductPreview("https://store.example/widget"),
    ).resolves.toMatchObject({ name: "Widget", priceCents: 1299 });
    expect(global.fetch).toHaveBeenCalledWith(
      "http://10.0.2.2:3001/product-previews",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ url: "https://store.example/widget" }),
      }),
    );
  });

  it("reports missing scraper configuration before making a request", async () => {
    Reflect.deleteProperty(process.env, "EXPO_PUBLIC_WEB_SCRAPER_URL");
    global.fetch = jest.fn();

    await expect(
      requestProductPreview("https://store.example/widget"),
    ).rejects.toThrow("Missing EXPO_PUBLIC_WEB_SCRAPER_URL.");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("reports when the scraper API cannot be reached", async () => {
    global.fetch = jest
      .fn()
      .mockRejectedValue(new TypeError("Failed to fetch"));

    await expect(
      requestProductPreview("https://store.example/widget"),
    ).rejects.toThrow("Could not reach the scraper API.");
  });

  it("returns the API's product error message", async () => {
    global.fetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { message: "Enter a valid HTTPS product URL." },
        }),
        { status: 400 },
      ),
    );

    await expect(requestProductPreview("not-a-url")).rejects.toThrow(
      "Enter a valid HTTPS product URL.",
    );
  });

  it("aborts a preview when the response body stalls", async () => {
    jest.useFakeTimers();
    try {
      const fetcher = jest.spyOn(global, "fetch").mockResolvedValue({
        ok: true,
        json: () => new Promise(() => {}),
      } as Response);
      const result = expect(
        requestProductPreview("https://store.example/widget"),
      ).rejects.toThrow("The scraper API took too long to respond.");

      await jest.advanceTimersByTimeAsync(15_000);
      await result;
      expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
