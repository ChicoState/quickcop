import { sendExpoPush } from './expo-push';

const message = {
  to: 'ExponentPushToken[test-token]',
  title: 'Price drop',
  body: 'A product price changed.',
};
describe('Expo push transport', () => {
  it('records Expo acceptance using its ticket ID', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: { status: 'ok', id: 'ticket-id' } }),
    });
    expect(await sendExpoPush(message, fetcher)).toEqual({
      kind: 'accepted',
      providerMessageId: 'ticket-id',
    });
  });
  it('classifies explicit rate limits as retryable', async () => {
    const fetcher = jest.fn().mockResolvedValue({ ok: false, status: 429 });
    expect(await sendExpoPush(message, fetcher)).toEqual({ kind: 'retry' });
  });
  it('backs off when an individual Expo ticket reports a device rate limit', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: { status: 'error', details: { error: 'MessageRateExceeded' } },
      }),
    });
    expect(await sendExpoPush(message, fetcher)).toEqual({ kind: 'retry' });
  });
  it('does not retry an ambiguous network failure automatically', async () => {
    const fetcher = jest.fn().mockRejectedValue(new Error('socket'));
    await expect(sendExpoPush(message, fetcher)).rejects.toThrow(
      'Ambiguous Expo response',
    );
  });
  it('marks unregistered devices as permanent failures without exposing tokens', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          status: 'error',
          message: 'private token',
          details: { error: 'DeviceNotRegistered' },
        },
      }),
    });
    expect(await sendExpoPush(message, fetcher)).toEqual({
      kind: 'failed',
      errorCode: 'device_not_registered',
    });
  });
  it('treats malformed success responses as ambiguous', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: { status: 'ok' } }),
    });
    await expect(sendExpoPush(message, fetcher)).rejects.toThrow(
      'Ambiguous Expo response',
    );
  });
  it('uses an optional server-side Expo access token', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: { status: 'ok', id: 'ticket-id' } }),
    });
    await sendExpoPush(message, fetcher, 'test-access-token');
    expect(fetcher).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer test-access-token',
        }),
      }),
    );
  });
});
