import { readApiUrl } from "../../lib/apiConfig";
import { supabase } from "../../lib/supabase";
import { withTimeout } from "../auth/authService";

export type ScreenshotAvailability =
  | "in_stock"
  | "out_of_stock"
  | "limited"
  | "unknown";

export type ScreenshotRecognition = {
  productName: string | null;
  retailer: string | null;
  displayedPrice: string | null;
  availability: ScreenshotAvailability;
  missingFields: Array<
    "productName" | "retailer" | "displayedPrice" | "availability"
  >;
  conflicts: string[];
  differentProducts: boolean;
  needsConfirmation: boolean;
};

export type ScreenshotRecognitionFailure =
  | "configuration"
  | "unauthorized"
  | "rate_limited"
  | "timeout"
  | "validation"
  | "network"
  | "unknown";

export type ScreenshotRecognitionResult =
  | { ok: true; data: ScreenshotRecognition }
  | { ok: false; failure: ScreenshotRecognitionFailure };

export const SCREENSHOT_RECOGNITION_TIMEOUT_MS = 30_000;
const MAX_SCREENSHOTS = 5;
const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024;
const MAX_TOTAL_SCREENSHOT_BYTES = 45 * 1024 * 1024;

export async function recognizeScreenshot(
  uri: string,
): Promise<ScreenshotRecognitionResult> {
  return recognizeScreenshots([uri]);
}

export async function recognizeScreenshots(
  uris: string[],
): Promise<ScreenshotRecognitionResult> {
  if (uris.length < 1 || uris.length > MAX_SCREENSHOTS) {
    return { ok: false, failure: "validation" };
  }
  if (!supabase) return { ok: false, failure: "configuration" };

  try {
    const apiUrl = readApiUrl();
    const { data } = await withTimeout(
      supabase.auth.getSession(),
      SCREENSHOT_RECOGNITION_TIMEOUT_MS,
      "Session lookup timed out.",
    );
    const token = data.session?.access_token;
    if (!token) return { ok: false, failure: "unauthorized" };

    const images: Blob[] = [];
    let totalBytes = 0;
    for (const uri of uris) {
      const imageResponse = await withTimeout(
        fetch(uri),
        SCREENSHOT_RECOGNITION_TIMEOUT_MS,
        "Screenshot read timed out.",
      );
      if (!imageResponse.ok) return { ok: false, failure: "network" };
      const image = await imageResponse.blob();
      if (image.size === 0 || image.size > MAX_SCREENSHOT_BYTES) {
        return { ok: false, failure: "validation" };
      }
      totalBytes += image.size;
      if (totalBytes > MAX_TOTAL_SCREENSHOT_BYTES) {
        return { ok: false, failure: "validation" };
      }
      images.push(image);
    }
    const body = new FormData();
    images.forEach((image, index) => {
      body.append("screenshots", image, `screenshot-${index + 1}.jpg`);
    });

    let response = await withTimeout(
      fetch(`${apiUrl}/screenshot-recognition`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body,
      }),
      SCREENSHOT_RECOGNITION_TIMEOUT_MS,
      "Screenshot recognition timed out.",
    );

    if (response.status === 401) {
      const { data: userData, error: userError } = await withTimeout(
        supabase.auth.getUser(),
        SCREENSHOT_RECOGNITION_TIMEOUT_MS,
        "Session validation timed out.",
      );
      if (userError || !userData.user) {
        return { ok: false, failure: "unauthorized" };
      }

      const { data: refreshedSession } = await withTimeout(
        supabase.auth.getSession(),
        SCREENSHOT_RECOGNITION_TIMEOUT_MS,
        "Session refresh timed out.",
      );
      const refreshedToken = refreshedSession.session?.access_token;
      if (!refreshedToken || refreshedToken === token) {
        return { ok: false, failure: "unauthorized" };
      }

      response = await withTimeout(
        fetch(`${apiUrl}/screenshot-recognition`, {
          method: "POST",
          headers: { Authorization: `Bearer ${refreshedToken}` },
          body,
        }),
        SCREENSHOT_RECOGNITION_TIMEOUT_MS,
        "Screenshot recognition retry timed out.",
      );
    }

    if (response.ok) {
      return {
        ok: true,
        data: normalizeRecognition(await response.json()),
      };
    }
    if (response.status === 401) return { ok: false, failure: "unauthorized" };
    if (response.status === 429) {
      return { ok: false, failure: "rate_limited" };
    }
    if (response.status === 504) {
      return { ok: false, failure: "timeout" };
    }
    if (response.status === 400 || response.status === 413) {
      return { ok: false, failure: "validation" };
    }
    return { ok: false, failure: "unknown" };
  } catch {
    try {
      readApiUrl();
    } catch {
      return { ok: false, failure: "configuration" };
    }
    return { ok: false, failure: "network" };
  }
}

function normalizeRecognition(value: unknown): ScreenshotRecognition {
  const result = value as Partial<ScreenshotRecognition>;
  return {
    productName:
      typeof result.productName === "string" ? result.productName : null,
    retailer: typeof result.retailer === "string" ? result.retailer : null,
    displayedPrice:
      typeof result.displayedPrice === "string" ? result.displayedPrice : null,
    availability: result.availability ?? "unknown",
    missingFields: Array.isArray(result.missingFields)
      ? result.missingFields
      : [],
    conflicts: Array.isArray(result.conflicts) ? result.conflicts : [],
    differentProducts: result.differentProducts === true,
    needsConfirmation: result.needsConfirmation === true,
  };
}
