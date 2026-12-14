import { DeliveryQueueAdapter } from './queue';

describe('DeliveryQueueAdapter', () => {
  it('claims a bounded lease and maps the delivery identity and channel', async () => {
    const rpc = jest.fn().mockResolvedValue({
      data: [
        {
          id: 12,
          event_id: 34,
          channel: 'push',
          lease_token: 'token',
          attempt_count: 1,
          retry_count: 0,
        },
      ],
      error: null,
    });
    const queue = new DeliveryQueueAdapter({ admin: { rpc } } as never);
    expect(await queue.claim()).toEqual([
      {
        id: 12,
        eventId: 34,
        channel: 'push',
        leaseToken: 'token',
        attemptCount: 1,
        retryCount: 0,
      },
    ]);
    expect(rpc).toHaveBeenCalledWith('claim_product_alert_deliveries', {
      p_limit: 1,
      p_lease_seconds: 60,
    });
  });

  it('finishes using the fencing token and reports an expired lease', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: false, error: null });
    const queue = new DeliveryQueueAdapter({ admin: { rpc } } as never);
    expect(
      await queue.finish(12, 'token', {
        status: 'queued',
        reason: 'defer',
        nextAttemptAt: new Date('2026-01-01T00:01:00Z'),
      }),
    ).toBe(false);
    expect(rpc).toHaveBeenCalledWith('finish_product_alert_delivery_v2', {
      p_id: 12,
      p_lease_token: 'token',
      p_status: 'queued',
      p_next_attempt_at: '2026-01-01T00:01:00.000Z',
      p_provider_message_id: null,
      p_error_code: null,
      p_is_retry: false,
    });
  });

  it('rejects malformed claims and masks database errors', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({
        data: [{ id: Number.MAX_SAFE_INTEGER + 1 }],
        error: null,
      })
      .mockResolvedValueOnce({ data: null, error: { message: 'secret' } });
    const queue = new DeliveryQueueAdapter({ admin: { rpc } } as never);
    await expect(queue.claim()).rejects.toThrow('Invalid delivery claim');
    await expect(queue.claim()).rejects.toThrow('Delivery claim failed');
  });
});
