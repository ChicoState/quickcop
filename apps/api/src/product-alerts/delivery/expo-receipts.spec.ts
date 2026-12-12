import { getExpoReceipts } from './expo-receipts';

describe('Expo receipt transport', () => {
  it('identifies rate-limited devices and provider credential problems without exposing provider details', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          a: {
            status: 'error',
            details: { error: 'MessageRateExceeded' },
            message: 'private',
          },
          b: {
            status: 'error',
            details: { error: 'InvalidCredentials' },
            message: 'private',
          },
          c: { status: 'error', details: { error: 'MismatchSenderId' } },
        },
      }),
    });
    await expect(getExpoReceipts(['a', 'b', 'c'], fetcher)).resolves.toEqual([
      { id: 'a', status: 'rate_limited' },
      { id: 'b', status: 'invalid_credentials' },
      { id: 'c', status: 'invalid_credentials' },
    ]);
  });
  it('distinguishes provider acceptance, unregistered devices, and pending tickets', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          a: { status: 'ok' },
          b: {
            status: 'error',
            details: { error: 'DeviceNotRegistered' },
            message: 'private',
          },
        },
      }),
    });
    const result = await getExpoReceipts(['a', 'b', 'c'], fetcher);
    expect(result).toEqual([
      { id: 'a', status: 'accepted_by_platform' },
      { id: 'b', status: 'device_not_registered' },
      { id: 'c', status: 'pending' },
    ]);
    expect(fetcher).toHaveBeenCalledWith(
      'https://exp.host/--/api/v2/push/getReceipts',
      expect.objectContaining({
        body: JSON.stringify({ ids: ['a', 'b', 'c'] }),
      }),
    );
  });
  it('rejects oversized, duplicate, and malformed ticket batches before making a request', async () => {
    const fetcher = jest.fn();
    await expect(getExpoReceipts(['a', 'a'], fetcher)).rejects.toThrow(
      'Invalid receipt IDs',
    );
    await expect(
      getExpoReceipts(
        Array.from({ length: 101 }, (_, i) => String(i)),
        fetcher,
      ),
    ).rejects.toThrow('Invalid receipt IDs');
    await expect(getExpoReceipts([''], fetcher)).rejects.toThrow(
      'Invalid receipt IDs',
    );
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('sends optional authorization and classifies other receipt errors safely', async () => {
    const fetcher = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        data: { a: { status: 'error', message: 'private' } },
      }),
    });
    await expect(getExpoReceipts(['a'], fetcher, 'secret')).resolves.toEqual([
      { id: 'a', status: 'failed' },
    ]);
    expect(fetcher).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer secret' }),
      }),
    );
  });
  it('fails closed when the provider response is malformed or unavailable', async () => {
    const fetcher = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ data: { a: { status: 'unexpected' } } }),
      })
      .mockRejectedValueOnce(new Error('private'));
    await expect(getExpoReceipts(['a'], fetcher)).rejects.toThrow(
      'Expo receipt request failed',
    );
    await expect(getExpoReceipts(['a'], fetcher)).rejects.toThrow(
      'Expo receipt request failed',
    );
  });
});
