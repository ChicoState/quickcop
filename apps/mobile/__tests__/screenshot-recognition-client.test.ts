jest.mock("../lib/supabase", () => ({
  supabase: { auth: { getSession: jest.fn(), getUser: jest.fn() } },
}));

import { supabase } from "../lib/supabase";
import { recognizeScreenshot } from "../features/api/screenshotRecognitionClient";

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
      },
    });
    expect(getUser).toHaveBeenCalledTimes(1);
    expect((global.fetch as jest.Mock).mock.calls[2][1].headers).toEqual({
      Authorization: "Bearer fresh-token",
    });
  });
});
