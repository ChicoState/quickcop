import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { Platform } from "react-native";

import {
  ApiConfigurationError,
  readApiUrl,
  readWebScraperUrl,
} from "../lib/apiConfig";

jest.mock("expo-device", () => ({ isDevice: true }));

const device = jest.requireMock<typeof import("expo-device")>("expo-device");

describe("readApiUrl", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("routes the local NestJS API to the Android emulator host", () => {
    jest.replaceProperty(Platform, "OS", "android");
    jest.replaceProperty(device, "isDevice", false);
    expect(
      readApiUrl({
        NODE_ENV: "development",
        EXPO_PUBLIC_API_URL: "http://localhost:3000/",
      }),
    ).toBe("http://10.0.2.2:3000");
  });

  it("requires the API URL", () => {
    expect(() => readApiUrl({})).toThrow("Missing EXPO_PUBLIC_API_URL.");
  });

  it("still requires the API URL in development", () => {
    expect(() => readApiUrl({ NODE_ENV: "development" })).toThrow(
      "Missing EXPO_PUBLIC_API_URL.",
    );
  });

  it("allows HTTPS API URLs and removes trailing slashes", () => {
    expect(
      readApiUrl({ EXPO_PUBLIC_API_URL: "https://api.quickcop.example///" }),
    ).toBe("https://api.quickcop.example");
  });

  it("allows HTTP only for local development hosts", () => {
    expect(
      readApiUrl({
        NODE_ENV: "development",
        EXPO_PUBLIC_API_URL: "http://10.0.2.2:3000",
      }),
    ).toBe("http://10.0.2.2:3000");
  });

  it("rejects HTTP outside local development", () => {
    expect(() =>
      readApiUrl({
        NODE_ENV: "production",
        EXPO_PUBLIC_API_URL: "http://api.quickcop.example",
      }),
    ).toThrow(ApiConfigurationError);
  });

  it("rejects credentials embedded in the API URL", () => {
    expect(() =>
      readApiUrl({
        EXPO_PUBLIC_API_URL: "https://user:password@api.quickcop.example",
      }),
    ).toThrow(ApiConfigurationError);
  });
});

describe("readWebScraperUrl", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each(["localhost", "127.0.0.1"])(
    "routes %s to the emulator host while preserving the port and path",
    (hostname) => {
      jest.replaceProperty(Platform, "OS", "android");
      jest.replaceProperty(device, "isDevice", false);

      expect(
        readWebScraperUrl({
          NODE_ENV: "development",
          EXPO_PUBLIC_WEB_SCRAPER_URL: `http://${hostname}:3001/api/`,
        }),
      ).toBe("http://10.0.2.2:3001/api");
    },
  );

  it.each(["web", "android"] as const)(
    "preserves localhost on %s outside the emulator",
    (platform) => {
      jest.replaceProperty(Platform, "OS", platform);
      jest.replaceProperty(device, "isDevice", true);

      expect(
        readWebScraperUrl({
          NODE_ENV: "development",
          EXPO_PUBLIC_WEB_SCRAPER_URL: "http://localhost:3001",
        }),
      ).toBe("http://localhost:3001");
    },
  );

  it("preserves HTTPS and rejects HTTP in production on the emulator", () => {
    jest.replaceProperty(Platform, "OS", "android");
    jest.replaceProperty(device, "isDevice", false);

    expect(
      readWebScraperUrl({
        NODE_ENV: "production",
        EXPO_PUBLIC_WEB_SCRAPER_URL: "https://scraper.example",
      }),
    ).toBe("https://scraper.example");
    expect(() =>
      readWebScraperUrl({
        NODE_ENV: "production",
        EXPO_PUBLIC_WEB_SCRAPER_URL: "http://localhost:3001",
      }),
    ).toThrow(ApiConfigurationError);
  });
});
