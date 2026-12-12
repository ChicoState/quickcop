import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import type { ExecutionContext } from "@nestjs/common";

import { WebScraperAuthGuard } from "../../apps/webScraper-api/src/web-scraper-auth.guard";

type AuthRequest = {
  headers: { authorization?: string };
  user?: { id: string };
};

function requestWith(authorization?: string) {
  const request: AuthRequest = { headers: { authorization } };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as ExecutionContext;
  return { request, context };
}

describe("WebScraperAuthGuard", () => {
  let guard: WebScraperAuthGuard;
  let fetcher: jest.Mock<typeof fetch>;

  beforeEach(() => {
    jest.replaceProperty(process, "env", {
      ...process.env,
      SUPABASE_URL: "https://project.supabase.co",
      SUPABASE_PUBLISHABLE_KEY: "test-publishable-key",
    });
    fetcher = jest.spyOn(globalThis, "fetch") as unknown as typeof fetcher;
    guard = new WebScraperAuthGuard();
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([undefined, "Basic credentials", "Bearer token, other-token"])(
    "rejects an absent or malformed authorization header (%s)",
    async (header) => {
      const { context } = requestWith(header);
      await expect(guard.canActivate(context)).rejects.toMatchObject({
        status: 401,
      });
      expect(fetcher).not.toHaveBeenCalled();
    },
  );

  it("assigns the verified Supabase account to the request", async () => {
    fetcher.mockResolvedValue(Response.json({ id: "verified-account" }));
    const { request, context } = requestWith("Bearer session-token");

    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user).toEqual({ id: "verified-account" });
    expect(fetcher).toHaveBeenCalledWith(
      "https://project.supabase.co/auth/v1/user",
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: "Bearer session-token",
          apikey: "test-publishable-key",
        }),
      }),
    );
  });

  it("rejects a token that Supabase does not recognize", async () => {
    fetcher.mockResolvedValue(
      Response.json({ message: "invalid token" }, { status: 401 }),
    );
    const { request, context } = requestWith("Bearer invalid-token");

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 401,
    });
    expect(request.user).toBeUndefined();
  });

  it("rejects a Supabase anonymous session", async () => {
    fetcher.mockResolvedValue(
      Response.json({ id: "anonymous-id", is_anonymous: true }),
    );
    const { context } = requestWith("Bearer anonymous-token");

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 401,
    });
  });

  it("reports a temporary failure when verification is unavailable", async () => {
    fetcher.mockResolvedValue(
      Response.json({ message: "unavailable" }, { status: 503 }),
    );
    const { context } = requestWith("Bearer session-token");

    await expect(guard.canActivate(context)).rejects.toMatchObject({
      status: 503,
    });
  });
});
