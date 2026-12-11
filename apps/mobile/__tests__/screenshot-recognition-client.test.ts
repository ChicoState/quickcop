jest.mock("../lib/supabase", () => ({
  supabase: { auth: { getSession: jest.fn(), getUser: jest.fn() } },
}));

import { supabase } from "../lib/supabase";
import {
  recognizeScreenshot,
  recognizeScreenshots,
} from "../features/api/screenshotRecognitionClient";

describe("recognizeScreenshot", () => {
  const getSession = supabase!.auth.getSession as jest.Mock;
  const getUser = supabase!.auth.getUser as jest.Mock;
  const originalFetch = global.fetch;
  const originalApiUrl = process.env.EXPO_PUBLIC_API_URL;

  beforeEach(() => {
    process.env.EXPO_PUBLIC_API_URL = "http://localhost:3000";
    getSession.mockResolvedValue({
      data: { session: { access_token: "token" } },
    });
    getUser.mockReset();
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalApiUrl === undefined) delete process.env.EXPO_PUBLIC_API_URL;
    else process.env.EXPO_PUBLIC_API_URL = originalApiUrl;
  });

  it("uploads the image and returns structured recognition data", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response("image", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            productName: "Headphones",
            retailer: null,
            displayedPrice: "$99.99",
            availability: "unknown",
            missingFields: [],
            conflicts: [],
            differentProducts: false,
            needsConfirmation: false,
          }),
          { status: 200 },
        ),
      );

    await expect(recognizeScreenshot("file:///product.png")).resolves.toEqual({
      ok: true,
      data: {
        productName: "Headphones",
        retailer: null,
        displayedPrice: "$99.99",
        availability: "unknown",
        missingFields: [],
        conflicts: [],
        differentProducts: false,
        needsConfirmation: false,
      },
    });
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect((global.fetch as jest.Mock).mock.calls[1][1].body).toBeInstanceOf(
      FormData,
    );
    expect((global.fetch as jest.Mock).mock.calls[1][1].headers).toEqual({
      Authorization: "Bearer token",
    });
  });

  it("maps rate limits and network failures without throwing", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response("image", { status: 200 }))
      .mockResolvedValueOnce(new Response("busy", { status: 429 }));
    await expect(recognizeScreenshot("file:///product.png")).resolves.toEqual({
      ok: false,
      failure: "rate_limited",
    });

    global.fetch = jest.fn().mockRejectedValue(new Error("offline"));
    await expect(recognizeScreenshot("file:///product.png")).resolves.toEqual({
      ok: false,
      failure: "network",
    });
  });

  it("maps the aligned backend timeout to a recoverable timeout", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response("image", { status: 200 }))
      .mockResolvedValueOnce(new Response("slow", { status: 504 }));

    await expect(recognizeScreenshot("file:///product.png")).resolves.toEqual({
      ok: false,
      failure: "timeout",
    });
  });

  it("refreshes the session token after an API 401 before reporting unauthorized", async () => {
    getUser.mockResolvedValue({
      data: { user: { id: "user-123" } },
      error: null,
    });
    getSession
      .mockResolvedValueOnce({
        data: { session: { access_token: "stale-token" } },
      })
      .mockResolvedValueOnce({
        data: { session: { access_token: "fresh-token" } },
      });
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response("image", { status: 200 }))
      .mockResolvedValueOnce(new Response("expired", { status: 401 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            productName: "Headphones",
            retailer: "Example Store",
            displayedPrice: "$99.99",
            availability: "in_stock",
            missingFields: [],
            conflicts: [],
            differentProducts: false,
            needsConfirmation: false,
          }),
          { status: 200 },
        ),
      );

    await expect(recognizeScreenshot("file:///product.png")).resolves.toEqual({
      ok: true,
      data: {
        productName: "Headphones",
        retailer: "Example Store",
        displayedPrice: "$99.99",
        availability: "in_stock",
        missingFields: [],
        conflicts: [],
        differentProducts: false,
        needsConfirmation: false,
      },
    });
    expect(getUser).toHaveBeenCalledTimes(1);
    expect((global.fetch as jest.Mock).mock.calls[2][1].headers).toEqual({
      Authorization: "Bearer fresh-token",
    });
  });

  it("uploads multiple images as one authenticated request", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce(new Response("one", { status: 200 }))
      .mockResolvedValueOnce(new Response("two", { status: 200 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            productName: "Camera",
            retailer: "Store",
            displayedPrice: "$20",
            availability: "in_stock",
            missingFields: [],
            conflicts: [],
            differentProducts: false,
            needsConfirmation: false,
          }),
          { status: 200 },
        ),
      );

    await expect(
      recognizeScreenshots(["file:///one.png", "file:///two.png"]),
    ).resolves.toMatchObject({ ok: true });
    const request = (global.fetch as jest.Mock).mock.calls[2][1];
    expect(request.body).toBeInstanceOf(FormData);
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });
});
