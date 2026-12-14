import { readApiUrl } from "../../lib/apiConfig";
import { supabase } from "../../lib/supabase";
import { withTimeout } from "../auth/authService";
import type { FailureKind, Result } from "./accountClient";

export type Product = {
  catalogId?: string;
  id: string;
  name: string;
  store: string;
  price: string;
  available: boolean | null;
  stockStatus?: "in_stock" | "out_of_stock" | "unknown";
  imageUrl: string | null;
  checkedAt: string | null;
  watched?: boolean;
};

const REQUEST_TIMEOUT_MS = 10_000;

async function request<T>(path: string, method = "GET"): Promise<Result<T>> {
  if (!supabase) return { ok: false, failure: { kind: "configuration" } };

  try {
    const apiUrl = readApiUrl();
    const { data } = await withTimeout(
      supabase.auth.getSession(),
      REQUEST_TIMEOUT_MS,
      "Session lookup timed out.",
    );
    const token = data.session?.access_token;
    if (!token) return { ok: false, failure: { kind: "unauthorized" } };

    const res = await withTimeout(
      fetch(`${apiUrl}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      }).then(async (response) => ({
        status: response.status,
        ok: response.ok,
        data:
          response.ok && response.status !== 204
            ? await response.json()
            : undefined,
      })),
      REQUEST_TIMEOUT_MS,
      "Product request timed out.",
    );
    if (res.ok) return { ok: true, data: res.data as T };

    const kind: FailureKind = res.status === 401 ? "unauthorized" : "unknown";
    return { ok: false, failure: { kind } };
  } catch {
    try {
      readApiUrl();
    } catch {
      return { ok: false, failure: { kind: "configuration" } };
    }
    return { ok: false, failure: { kind: "network" } };
  }
}

export async function loadProducts(): Promise<Result<Product[]>> {
  return request<Product[]>("/products");
}

export function loadWatchedProducts() {
  return request<Product[]>("/products/watched");
}

export function setProductWatched(id: string, watched: boolean) {
  return request<void>(
    `/products/${encodeURIComponent(id)}/watch`,
    watched ? "PUT" : "DELETE",
  );
}
