import { isDevice } from "expo-device";
import { Platform } from "react-native";

export class ApiConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApiConfigurationError";
  }
}

export function readApiUrl(
  environment: Record<string, string | undefined> = {
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    NODE_ENV: process.env.NODE_ENV,
  },
): string {
  return readServiceUrl("EXPO_PUBLIC_API_URL", environment);
}

export function readWebScraperUrl(
  environment: Record<string, string | undefined> = {
    NODE_ENV: process.env.NODE_ENV,
    EXPO_PUBLIC_WEB_SCRAPER_URL: process.env.EXPO_PUBLIC_WEB_SCRAPER_URL,
  },
): string {
  return readServiceUrl("EXPO_PUBLIC_WEB_SCRAPER_URL", environment);
}

function emulatorUrl(url: string, nodeEnv: string | undefined) {
  if (nodeEnv === "development" && Platform.OS === "android" && !isDevice) {
    // The Android Studio emulator exposes the host loopback at 10.0.2.2.
    return url.replace(
      /^http:\/\/(?:localhost|127\.0\.0\.1)(?=[:/?#]|$)/i,
      "http://10.0.2.2",
    );
  }
  return url;
}

function readServiceUrl(
  variable: string,
  environment: Record<string, string | undefined>,
): string {
  const rawUrl = environment[variable]?.trim();
  if (!rawUrl) {
    throw new ApiConfigurationError(`Missing ${variable}.`);
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new ApiConfigurationError(`${variable} must be a valid URL.`);
  }

  const localDevelopmentUrl =
    (environment.NODE_ENV === "development" ||
      environment.NODE_ENV === "test") &&
    ["localhost", "127.0.0.1", "10.0.2.2"].includes(parsedUrl.hostname);
  if (
    parsedUrl.protocol !== "https:" &&
    !(parsedUrl.protocol === "http:" && localDevelopmentUrl)
  ) {
    throw new ApiConfigurationError(
      `${variable} must use HTTPS outside local development.`,
    );
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new ApiConfigurationError(
      `${variable} must not contain credentials.`,
    );
  }

  return emulatorUrl(rawUrl.replace(/\/+$/, ""), environment.NODE_ENV);
}
