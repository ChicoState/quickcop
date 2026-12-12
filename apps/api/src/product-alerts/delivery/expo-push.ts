import { DeliveryResult } from './dispatch';

const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
}

/**
 * One destination per request. An Expo ticket is acceptance, not device delivery.
 * https://docs.expo.dev/push-notifications/sending-notifications/#push-tickets
 * This adapter is not wired to a running worker.
 */
export async function sendExpoPush(
  message: ExpoPushMessage,
  fetcher: typeof fetch = fetch,
  accessToken?: string,
): Promise<DeliveryResult> {
  if (
    !/^(?:ExpoPushToken|ExponentPushToken)\[[A-Za-z0-9_-]{1,256}\]$/.test(
      message.to,
    ) ||
    !message.title ||
    !message.body
  ) {
    return { kind: 'failed', errorCode: 'invalid_push_message' };
  }
  let response: Response;
  try {
    response = await fetcher(EXPO_SEND_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new Error('Ambiguous Expo response');
  }
  if (response.status === 429) return { kind: 'retry' };
  if (response.status >= 500) throw new Error('Ambiguous Expo response');
  if (!response.ok)
    return { kind: 'failed', errorCode: 'expo_request_rejected' };
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new Error('Ambiguous Expo response');
  }
  if (!body || typeof body !== 'object')
    throw new Error('Ambiguous Expo response');
  const data = (body as { data?: unknown }).data;
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Ambiguous Expo response');
  const ticket = data as {
    status?: unknown;
    id?: unknown;
    details?: { error?: unknown };
  };
  if (
    ticket.status === 'ok' &&
    typeof ticket.id === 'string' &&
    ticket.id.length > 0 &&
    ticket.id.length <= 256
  )
    return { kind: 'accepted', providerMessageId: ticket.id };
  if (
    ticket.status === 'error' &&
    ticket.details?.error === 'MessageRateExceeded'
  )
    return { kind: 'retry' };
  if (ticket.status === 'error')
    return {
      kind: 'failed',
      errorCode:
        ticket.details?.error === 'DeviceNotRegistered'
          ? 'device_not_registered'
          : 'expo_ticket_rejected',
    };
  throw new Error('Ambiguous Expo response');
}
