import { readApiUrl } from "../../lib/apiConfig";
import { supabase } from "../../lib/supabase";
import { withTimeout } from "../auth/authService";
import type {
  AlertRequest,
  AlertStore,
  AlertSubmitResult,
} from "../product-alerts/AlertCreationForm";

const TIMEOUT_MS = 10_000;

export type QuietHours = {
  timeZone: string;
  pushStartMinute: number | null;
  pushEndMinute: number | null;
  emailStartMinute: number | null;
  emailEndMinute: number | null;
  smsStartMinute: number | null;
  smsEndMinute: number | null;
};

async function request(
  path: string,
  init?: RequestInit,
): Promise<Response | null> {
  if (!supabase) return null;
  try {
    const { data } = await withTimeout(
      supabase.auth.getSession(),
      TIMEOUT_MS,
      "Session lookup timed out.",
    );
    const token = data.session?.access_token;
    if (!token) return null;
    return await withTimeout(
      fetch(`${readApiUrl()}${path}`, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      }),
      TIMEOUT_MS,
      "Alert request timed out.",
    );
  } catch {
    return null;
  }
}

export async function loadEligibleAlertStores(
  productId: string,
): Promise<AlertStore[] | null> {
  const response = await request(
    `/product-alerts/${encodeURIComponent(productId)}/stores`,
  );
  if (!response?.ok) return null;
  try {
    const data: unknown = await response.json();
    if (
      !Array.isArray(data) ||
      !data.every(
        (item) =>
          item && typeof item.id === "string" && typeof item.name === "string",
      )
    )
      return null;
    return data as AlertStore[];
  } catch {
    return null;
  }
}

export async function createProductAlert(
  input: AlertRequest,
): Promise<AlertSubmitResult> {
  const { type, ...body } = input;
  const response = await request(`/product-alerts/${type}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  if (response?.ok) return "created";
  if (type === "restock" && response?.status === 409)
    return "confirmation_required";
  return "error";
}

export async function loadQuietHours(): Promise<QuietHours | null> {
  const response = await request("/product-alerts/preferences/quiet-hours");
  if (!response?.ok) return null;
  try {
    const data: unknown = await response.json();
    if (!data || typeof data !== "object") return null;
    const row = data as Record<string, unknown>;
    if (typeof row.timeZone !== "string" || !row.timeZone) return null;
    for (const key of [
      "pushStartMinute",
      "pushEndMinute",
      "emailStartMinute",
      "emailEndMinute",
      "smsStartMinute",
      "smsEndMinute",
    ]) {
      const value = row[key];
      if (
        value !== null &&
        (typeof value !== "number" ||
          !Number.isInteger(value) ||
          value < 0 ||
          value > 1439)
      )
        return null;
    }
    for (const channel of ["push", "email", "sms"]) {
      const start = row[`${channel}StartMinute`];
      const end = row[`${channel}EndMinute`];
      if (
        (start === null) !== (end === null) ||
        (start !== null && start === end)
      )
        return null;
    }
    new Intl.DateTimeFormat("en-US", { timeZone: row.timeZone });
    return row as unknown as QuietHours;
  } catch {
    return null;
  }
}

export async function saveQuietHours(settings: QuietHours): Promise<boolean> {
  const response = await request("/product-alerts/preferences/quiet-hours", {
    method: "PUT",
    body: JSON.stringify(settings),
  });
  return response?.ok === true;
}

export type SavedProductAlert = {
  id: string;
  productId: string;
  name: string;
  type: "price_drop" | "restock";
  enabled: boolean;
  thresholdPercent: number | null;
  baselineMinor: number | null;
  channels: string[];
  anyStore?: boolean;
  storeIds?: string[];
};

export async function loadProductAlerts(): Promise<SavedProductAlert[] | null> {
  const response = await request("/product-alerts");
  if (!response?.ok) return null;
  try {
    return parseSavedAlerts(await response.json());
  } catch {
    return null;
  }
}

function parseSavedAlerts(data: unknown): SavedProductAlert[] | null {
  if (!Array.isArray(data)) return null;
  const alerts: SavedProductAlert[] = [];
  for (const item of data) {
    if (
      !item ||
      typeof item.id !== "string" ||
      typeof item.product_id !== "string" ||
      !item.products ||
      typeof item.products.name !== "string" ||
      (item.alert_type !== "price_drop" && item.alert_type !== "restock") ||
      typeof item.enabled !== "boolean" ||
      !Array.isArray(item.channels) ||
      !item.channels.every((channel: unknown) => typeof channel === "string") ||
      !(
        item.threshold_percent === null ||
        Number.isInteger(item.threshold_percent)
      ) ||
      !(
        item.baseline_minor === null ||
        Number.isSafeInteger(item.baseline_minor)
      )
    )
      return null;
    if (
      item.alert_type === "restock" &&
      (typeof item.any_store !== "boolean" ||
        !Array.isArray(item.product_alert_stores) ||
        !item.product_alert_stores.every(
          (entry: unknown) =>
            !!entry &&
            typeof entry === "object" &&
            typeof (entry as { store_id?: unknown }).store_id === "string",
        ))
    )
      return null;
    alerts.push({
      id: item.id,
      productId: item.product_id,
      name: item.products.name,
      type: item.alert_type,
      enabled: item.enabled,
      thresholdPercent: item.threshold_percent,
      baselineMinor: item.baseline_minor,
      channels: item.channels,
      ...(item.alert_type === "restock"
        ? {
            anyStore: item.any_store,
            storeIds: item.product_alert_stores.map(
              (entry: { store_id: string }) => entry.store_id,
            ),
          }
        : {}),
    });
  }
  return alerts;
}

export async function deleteProductAlert(id: string): Promise<boolean> {
  const response = await request(`/product-alerts/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  return response?.ok === true;
}

export async function setProductAlertEnabled(
  id: string,
  enabled: boolean,
): Promise<boolean> {
  const response = await request(
    `/product-alerts/${encodeURIComponent(id)}/enabled`,
    {
      method: "PATCH",
      body: JSON.stringify({ enabled }),
    },
  );
  return response?.ok === true;
}

export async function resetProductAlertBaseline(
  id: string,
): Promise<{ baselineMinor: number | null } | null> {
  const response = await request(
    `/product-alerts/${encodeURIComponent(id)}/baseline-reset`,
    { method: "POST" },
  );
  if (!response?.ok) return null;
  try {
    const data: unknown = await response.json();
    if (!data || typeof data !== "object") return null;
    const baseline = (data as Record<string, unknown>).baseline_minor;
    if (
      baseline !== null &&
      (!Number.isSafeInteger(baseline) || (baseline as number) <= 0)
    )
      return null;
    return { baselineMinor: baseline as number | null };
  } catch {
    return null;
  }
}

export async function updatePriceAlert(
  id: string,
  thresholdPercent: number,
  channels: string[],
): Promise<boolean> {
  const response = await request(
    `/product-alerts/${encodeURIComponent(id)}/price-settings`,
    {
      method: "PUT",
      body: JSON.stringify({ thresholdPercent, channels }),
    },
  );
  return response?.ok === true;
}

export async function updateRestockAlert(
  id: string,
  storeIds: string[] | null,
  channels: string[],
): Promise<boolean> {
  const response = await request(
    `/product-alerts/${encodeURIComponent(id)}/restock-settings`,
    {
      method: "PUT",
      body: JSON.stringify({
        ...(storeIds === null ? {} : { storeIds }),
        channels,
      }),
    },
  );
  return response?.ok === true;
}

export type AlertStoreExclusion = {
  id: string;
  name: string;
  excluded: boolean;
};
export async function loadAlertStoreExclusions(): Promise<
  AlertStoreExclusion[] | null
> {
  const response = await request("/product-alerts/stores");
  if (!response?.ok) return null;
  try {
    const data: unknown = await response.json();
    if (
      !Array.isArray(data) ||
      !data.every(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          typeof item.excluded === "boolean",
      )
    )
      return null;
    return data as AlertStoreExclusion[];
  } catch {
    return null;
  }
}
export async function setAlertStoreExcluded(
  id: string,
  excluded: boolean,
): Promise<boolean> {
  const response = await request(
    `/product-alerts/stores/${encodeURIComponent(id)}/excluded`,
    { method: "PUT", body: JSON.stringify({ excluded }) },
  );
  return response?.ok === true;
}

export async function loadAlertStoreExclusionsPage(
  after?: string,
): Promise<{ items: AlertStoreExclusion[]; nextCursor: string | null } | null> {
  const response = await request(
    `/product-alerts/stores/page${after ? `?after=${encodeURIComponent(after)}` : ""}`,
  );
  if (!response?.ok) return null;
  try {
    const data: unknown = await response.json();
    if (!data || typeof data !== "object") return null;
    const page = data as { items?: unknown; nextCursor?: unknown };
    if (
      !Array.isArray(page.items) ||
      !page.items.every(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.name === "string" &&
          typeof item.excluded === "boolean",
      ) ||
      !(page.nextCursor === null || typeof page.nextCursor === "string")
    )
      return null;
    return {
      items: page.items as AlertStoreExclusion[],
      nextCursor: page.nextCursor,
    };
  } catch {
    return null;
  }
}

export async function loadProductAlertsPage(
  after?: string,
): Promise<{ items: SavedProductAlert[]; nextCursor: string | null } | null> {
  const response = await request(
    `/product-alerts/page${after ? `?after=${encodeURIComponent(after)}` : ""}`,
  );
  if (!response?.ok) return null;
  try {
    const data: unknown = await response.json();
    if (!data || typeof data !== "object") return null;
    const page = data as { items?: unknown; nextCursor?: unknown };
    const items = parseSavedAlerts(page.items);
    if (
      !items ||
      !(page.nextCursor === null || typeof page.nextCursor === "string")
    )
      return null;
    return { items, nextCursor: page.nextCursor };
  } catch {
    return null;
  }
}
