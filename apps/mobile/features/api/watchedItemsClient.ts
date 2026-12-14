import { readWebScraperUrl } from "../../lib/apiConfig";

export type WatchedItem = {
  id: string;
  name: string;
  store: string;
  currentPrice: string;
  targetPrice: string;
  alertEnabled: boolean;
  imageUrl?: string;
  sourceUrl?: string;
};

export type NewWatchedItem = Omit<
  WatchedItem,
  "id" | "alertEnabled" | "sourceUrl"
> & {
  sourceUrl: string;
};

const REQUEST_TIMEOUT_MS = 15_000;

export function listWatchedItems(token: string, signal: AbortSignal) {
  return request<WatchedItem[]>(token, "", { method: "GET" }, signal);
}

export function saveWatchedItem(token: string, item: NewWatchedItem) {
  return request<WatchedItem>(token, "", {
    method: "POST",
    body: JSON.stringify(item),
  });
}

export function updateWatchedItemAlert(
  token: string,
  id: string,
  alertEnabled: boolean,
) {
  return request<WatchedItem>(token, `/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ alertEnabled }),
  });
}

export function removeWatchedItem(token: string, id: string) {
  return request<void>(token, `/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

async function request<T>(
  token: string,
  path: string,
  init: RequestInit,
  signal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    abort();
  }, REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(
      `${readWebScraperUrl()}/watched-items${path}`,
      {
        ...init,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body ? { "Content-Type": "application/json" } : {}),
        },
        redirect: "error",
        signal: controller.signal,
      },
    );
    if (response.status === 401) {
      throw new Error("Sign in again to access your watched items.");
    }
    if (response.status === 404 && init.method === "DELETE") {
      return undefined as T;
    }
    if (!response.ok) {
      const body = await response.json().catch(() => null);
      throw new Error(
        typeof body?.message === "string"
          ? body.message
          : "We could not access your watched items.",
      );
    }
    return response.status === 204 ? (undefined as T) : await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    if (timedOut) {
      throw new Error("The scraper API took too long to respond. Try again.");
    }
    if (error instanceof TypeError) {
      throw new Error("Could not reach the scraper API.");
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
