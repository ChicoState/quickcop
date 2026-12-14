import type { Session } from "@supabase/supabase-js";

import { readApiUrl } from "../../lib/apiConfig";
import { supabase } from "../../lib/supabase";
import { withTimeout } from "../auth/authService";
import {
  normalizeNotificationPreferences,
  type AccountInfo,
  type AccountProfileChanges,
  type AlertType,
  type DeliveryChannel,
  type NotificationPreferences,
} from "../account/types";

export type FailureKind =
  | "configuration"
  | "unauthorized"
  | "conflict"
  | "validation"
  | "network"
  | "unknown";

export type Result<T> =
  | { ok: true; data: T }
  | { ok: false; failure: { kind: FailureKind } };

export class AccountSaveError extends Error {}

type ApiAccount = {
  profile: {
    username: string;
    displayName: string | null;
    phone: string | null;
  };
  notificationPreferences: NotificationPreferences;
  notificationPreferencesRevision: string;
};

const REQUEST_TIMEOUT_MS = 10_000;
const PREFERENCE_READ_WAIT_MS = 1_000;
const MAX_PREFERENCE_ATTEMPTS = 4;
const pendingPreferenceSaves = new Map<string, Map<string, Promise<void>>>();
let preferenceRegistration: Promise<unknown> = Promise.resolve();

function isInvalidSessionError(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    (error.status === 401 || error.status === 403)
  );
}

async function readSession() {
  if (!supabase) return null;
  const { data } = await withTimeout(
    supabase.auth.getSession(),
    REQUEST_TIMEOUT_MS,
    "Session lookup timed out.",
  );
  return data.session;
}

async function request<T = void>(
  path: string,
  init: RequestInit = {},
  {
    accessToken,
    readBody = true,
  }: { accessToken?: string; readBody?: boolean } = {},
): Promise<Result<T>> {
  if (!supabase) return { ok: false, failure: { kind: "configuration" } };

  const controller = new AbortController();
  try {
    const apiUrl = readApiUrl();
    const token = accessToken ?? (await readSession())?.access_token;
    if (!token) return { ok: false, failure: { kind: "unauthorized" } };

    async function send(): Promise<Result<T>> {
      const res = await fetch(`${apiUrl}${path}`, {
        ...init,
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
      });
      if (res.ok)
        return {
          ok: true,
          data: (readBody ? await res.json() : undefined) as T,
        };

      if (res.status === 401) {
        const { data, error } = await supabase!.auth.getUser(token);
        return {
          ok: false,
          failure: {
            kind: error
              ? isInvalidSessionError(error)
                ? "unauthorized"
                : "network"
              : data.user
                ? "unknown"
                : "unauthorized",
          },
        };
      }
      const kind: FailureKind =
        res.status === 409
          ? "conflict"
          : res.status === 400 || res.status === 422
            ? "validation"
            : "unknown";
      return { ok: false, failure: { kind } };
    }

    return await withTimeout(
      send(),
      REQUEST_TIMEOUT_MS,
      "Account request timed out.",
    );
  } catch {
    try {
      readApiUrl();
    } catch {
      return { ok: false, failure: { kind: "configuration" } };
    }
    return { ok: false, failure: { kind: "network" } };
  } finally {
    controller.abort();
  }
}

export async function loadAccount(): Promise<
  Result<Omit<AccountInfo, "pushAvailability">>
> {
  if (!supabase) return { ok: false, failure: { kind: "configuration" } };

  const registered = preferenceRegistration;
  try {
    const session = await readSession();
    if (!session) return { ok: false, failure: { kind: "unauthorized" } };

    // Give in-flight changes time to settle without making account loading depend on them.
    await withTimeout(
      registered.then(() =>
        Promise.allSettled(
          pendingPreferenceSaves.get(session.user.id)?.values() ?? [],
        ),
      ),
      PREFERENCE_READ_WAIT_MS,
    ).catch(() => undefined);
    const api = await request<ApiAccount>(
      "/account",
      {},
      { accessToken: session.access_token },
    );
    if (!api.ok) return api;

    // The email lives in Supabase Auth, not in our tables.
    const { data, error } = await withTimeout(
      supabase.auth.getUser(session.access_token),
      REQUEST_TIMEOUT_MS,
      "Session lookup timed out.",
    );
    if (error || !data.user) {
      return {
        ok: false,
        failure: {
          kind:
            !error || isInvalidSessionError(error) ? "unauthorized" : "network",
        },
      };
    }

    const verifiedEmail = data.user.email ?? "";
    const pendingEmail = data.user.new_email ?? null;

    return {
      ok: true,
      data: {
        username: api.data.profile.username,
        phone: api.data.profile.phone,
        notificationPreferences: normalizeNotificationPreferences(
          api.data.notificationPreferences,
        ),
        verifiedEmail,
        pendingEmail,
        email: pendingEmail ?? verifiedEmail,
      },
    };
  } catch {
    return { ok: false, failure: { kind: "network" } };
  }
}

export function saveNotificationPreference(
  alertType: AlertType,
  channel: DeliveryChannel,
  enabled: boolean,
): Promise<void> {
  const sessionLookup = readSession().catch(() => null);
  // Register taps in order even if their session lookups finish out of order.
  const registration = preferenceRegistration.then(async () => {
    const session = await sessionLookup;
    if (!session)
      throw new AccountSaveError("Could not save the alert preference.");
    return {
      operation: queuePreferenceSave(session, alertType, channel, enabled),
    };
  });
  preferenceRegistration = registration.catch(() => undefined);
  return registration.then(({ operation }) => operation);
}

async function queuePreferenceSave(
  session: Session,
  alertType: AlertType,
  channel: DeliveryChannel,
  enabled: boolean,
) {
  const {
    access_token: accessToken,
    user: { id: accountId },
  } = session;
  const saves =
    pendingPreferenceSaves.get(accountId) ?? new Map<string, Promise<void>>();
  pendingPreferenceSaves.set(accountId, saves);
  const key = `${alertType}.${channel}`;
  const previous = saves.get(key) ?? Promise.resolve();

  async function save() {
    for (let attempt = 0; attempt < MAX_PREFERENCE_ATTEMPTS; attempt += 1) {
      const account = await request<
        Pick<ApiAccount, "notificationPreferencesRevision">
      >("/account", {}, { accessToken });
      if (
        !account.ok ||
        typeof account.data.notificationPreferencesRevision !== "string"
      )
        break;

      const result = await request(
        "/account/notification-preferences",
        {
          method: "PATCH",
          body: JSON.stringify({
            [alertType]: { [channel]: enabled },
            expectedRevision: account.data.notificationPreferencesRevision,
          }),
        },
        { accessToken, readBody: false },
      );
      if (result.ok) return;
      if (result.failure.kind !== "conflict") break;
    }
    throw new AccountSaveError("Could not save the alert preference.");
  }

  const operation = previous.then(save, save);
  saves.set(key, operation);
  try {
    await operation;
  } finally {
    if (saves.get(key) === operation) {
      saves.delete(key);
      if (saves.size === 0) pendingPreferenceSaves.delete(accountId);
    }
  }
}

export async function saveAccount(next: AccountProfileChanges): Promise<void> {
  const { email, username, phone } = next;
  if (username !== undefined || phone !== undefined) {
    const profile = await request(
      "/account/profile",
      {
        method: "PATCH",
        body: JSON.stringify({ username, phone }),
      },
      { readBody: false },
    );
    if (!profile.ok) {
      throw new AccountSaveError(
        profile.failure.kind === "conflict"
          ? "That username is taken."
          : profile.failure.kind === "network"
            ? "Unable to connect. Try again."
            : profile.failure.kind === "validation"
              ? "Check your username (letters, numbers, underscores) and phone number (digits, optional +)."
              : "We could not save your changes. Try again.",
      );
    }
  }

  if (email === undefined) return;
  // Email changes go through Supabase's confirmation flow, never our tables.
  const errorMessage = "Couldn’t start the email change. Try again.";
  if (!supabase) throw new AccountSaveError(errorMessage);
  try {
    const { data, error: userError } = await withTimeout(
      supabase.auth.getUser(),
      REQUEST_TIMEOUT_MS,
      "Session lookup timed out.",
    );
    if (userError || !data.user) throw new AccountSaveError(errorMessage);
    const currentTarget = data.user.new_email ?? data.user.email;
    if (email !== currentTarget) {
      const { error } = await withTimeout(
        supabase.auth.updateUser({ email }),
        REQUEST_TIMEOUT_MS,
        "Email change timed out.",
      );
      if (error) throw new AccountSaveError(errorMessage);
    }
  } catch (error) {
    if (error instanceof AccountSaveError) throw error;
    throw new AccountSaveError(errorMessage);
  }
}
