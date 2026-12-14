const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';

export interface ExpoReceipt {
  id: string;
  status:
    | 'accepted_by_platform'
    | 'device_not_registered'
    | 'rate_limited'
    | 'invalid_credentials'
    | 'failed'
    | 'pending';
}

/** Provider acceptance does not establish that a user received a notification. */
export async function getExpoReceipts(
  ids: string[],
  fetcher: typeof fetch = fetch,
  accessToken?: string,
): Promise<ExpoReceipt[]> {
  if (
    ids.length === 0 ||
    ids.length > 100 ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => typeof id !== 'string' || !id.trim() || id.length > 256)
  )
    throw new Error('Invalid receipt IDs');

  try {
    const response = await fetcher(EXPO_RECEIPTS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ ids }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error();
    const body: unknown = await response.json();
    if (!body || typeof body !== 'object' || Array.isArray(body))
      throw new Error();
    const data = (body as { data?: unknown }).data;
    if (!data || typeof data !== 'object' || Array.isArray(data))
      throw new Error();
    return ids.map((id): ExpoReceipt => {
      if (!Object.prototype.hasOwnProperty.call(data, id))
        return { id, status: 'pending' };
      const receipt: unknown = (data as Record<string, unknown>)[id];
      if (!receipt || typeof receipt !== 'object' || Array.isArray(receipt))
        throw new Error();
      const value = receipt as {
        status?: unknown;
        details?: { error?: unknown };
      };
      if (value.status === 'ok') return { id, status: 'accepted_by_platform' };
      if (value.status === 'error') {
        switch (value.details?.error) {
          case 'DeviceNotRegistered':
            return { id, status: 'device_not_registered' };
          case 'MessageRateExceeded':
            return { id, status: 'rate_limited' };
          case 'InvalidCredentials':
          case 'MismatchSenderId':
            return { id, status: 'invalid_credentials' };
          default:
            return { id, status: 'failed' };
        }
      }
      throw new Error();
    });
  } catch {
    throw new Error('Expo receipt request failed');
  }
}
