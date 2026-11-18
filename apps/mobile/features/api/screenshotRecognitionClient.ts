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
};

export type ScreenshotRecognitionFailure =
  | "configuration"
  | "unauthorized"
  | "rate_limited"
  | "validation"
  | "network"
  | "unknown";

export type ScreenshotRecognitionResult =
  | { ok: true; data: ScreenshotRecognition }
  | { ok: false; failure: ScreenshotRecognitionFailure };

const REQUEST_TIMEOUT_MS = 80_000;

export async function recognizeScreenshot(
  uri: string,
): Promise<ScreenshotRecognitionResult> {
  if (!supabase) return { ok: false, failure: "configuration" };

  try {
    const apiUrl = readApiUrl();
    const { data } = await withTimeout(
      supabase.auth.getSession(),
      REQUEST_TIMEOUT_MS,
      "Session lookup timed out.",
    );
    const token = data.session?.access_token;
    if (!token) return { ok: false, failure: "unauthorized" };

    const imageResponse = await withTimeout(
      fetch(uri),
      REQUEST_TIMEOUT_MS,
      "Screenshot read timed out.",
    );
    if (!imageResponse.ok) return { ok: false, failure: "network" };
    const image = await imageResponse.blob();
    const body = new FormData();
    body.append("screenshot", image, "screenshot.jpg");

    let response = await withTimeout(
      fetch(`${apiUrl}/screenshot-recognition`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body,
      }),
      REQUEST_TIMEOUT_MS,
      "Screenshot recognition timed out.",
    );

    if (response.status === 401) {
      const { data: userData, error: userError } = await withTimeout(
        supabase.auth.getUser(),
        REQUEST_TIMEOUT_MS,
        "Session validation timed out.",
      );
      if (userError || !userData.user) {
        return { ok: false, failure: "unauthorized" };
      }

      const { data: refreshedSession } = await withTimeout(
        supabase.auth.getSession(),
        REQUEST_TIMEOUT_MS,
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
        REQUEST_TIMEOUT_MS,
        "Screenshot recognition retry timed out.",
      );
    }

    if (response.ok) {
      return {
        ok: true,
        data: (await response.json()) as ScreenshotRecognition,
      };
    }
    if (response.status === 401) return { ok: false, failure: "unauthorized" };
    if (response.status === 429) {
      return { ok: false, failure: "rate_limited" };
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
