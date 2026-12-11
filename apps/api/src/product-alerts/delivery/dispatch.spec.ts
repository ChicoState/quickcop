import {
  dispatchBatch,
  type DeliveryQueue,
  type DeliveryHandler,
} from './dispatch';

describe('dispatchBatch', () => {
  it('finishes each claimed delivery independently and schedules transient failures', async () => {
    const queue: DeliveryQueue = {
      claim: jest.fn().mockResolvedValue([
        {
          id: 1,
          eventId: 1,
          channel: 'push',
          leaseToken: 'a',
          attemptCount: 1,
          retryCount: 0,
        },
        {
          id: 2,
          eventId: 2,
          channel: 'push',
          leaseToken: 'b',
          attemptCount: 2,
          retryCount: 1,
        },
        {
          id: 3,
          eventId: 3,
          channel: 'push',
          leaseToken: 'c',
          attemptCount: 5,
          retryCount: 4,
        },
      ]),
      finish: jest.fn().mockResolvedValue(true),
    };
    const handler: DeliveryHandler = jest
      .fn()
      .mockResolvedValueOnce({ kind: 'accepted', providerMessageId: 'message' })
      .mockResolvedValueOnce({ kind: 'retry' })
      .mockResolvedValueOnce({ kind: 'retry' });
    const now = new Date('2026-01-01T00:00:00Z');
    await dispatchBatch(queue, handler, now, () => 0);
    expect(queue.finish).toHaveBeenCalledWith(1, 'a', {
      status: 'accepted',
      providerMessageId: 'message',
    });
    expect(queue.finish).toHaveBeenCalledWith(2, 'b', {
      status: 'queued',
      reason: 'retry',
      nextAttemptAt: new Date('2026-01-01T00:01:00Z'),
    });
    expect(queue.finish).toHaveBeenCalledWith(3, 'c', {
      status: 'failed',
      errorCode: 'retry_exhausted',
      retry: true,
    });
  });

  it('does not claim more work when the queue claim fails', async () => {
    const queue: DeliveryQueue = {
      claim: jest.fn().mockRejectedValue(new Error('unavailable')),
      finish: jest.fn(),
    };
    const handler: DeliveryHandler = jest.fn();
    await expect(
      dispatchBatch(queue, handler, new Date(), () => 0),
    ).rejects.toThrow('unavailable');
    expect(handler).not.toHaveBeenCalled();
  });

  it('leaves an ambiguous handler failure leased for recovery and continues other deliveries', async () => {
    const queue: DeliveryQueue = {
      claim: jest.fn().mockResolvedValue([
        {
          id: 1,
          eventId: 1,
          channel: 'push',
          leaseToken: 'a',
          attemptCount: 1,
          retryCount: 0,
        },
        {
          id: 2,
          eventId: 2,
          channel: 'push',
          leaseToken: 'b',
          attemptCount: 1,
          retryCount: 0,
        },
      ]),
      finish: jest.fn().mockResolvedValue(true),
    };
    const handler: DeliveryHandler = jest
      .fn()
      .mockRejectedValueOnce(new Error('ambiguous'))
      .mockResolvedValueOnce({ kind: 'suppressed' });
    await dispatchBatch(queue, handler, new Date(), () => 0);
    expect(queue.finish).toHaveBeenCalledTimes(1);
    expect(queue.finish).toHaveBeenCalledWith(2, 'b', { status: 'suppressed' });
  });
  it('reports ambiguous failures and lost leases without exposing provider errors', async () => {
    const queue: DeliveryQueue = {
      claim: jest.fn().mockResolvedValue([
        {
          id: 1,
          eventId: 1,
          channel: 'push',
          leaseToken: 'a',
          attemptCount: 1,
          retryCount: 0,
        },
        {
          id: 2,
          eventId: 2,
          channel: 'push',
          leaseToken: 'b',
          attemptCount: 1,
          retryCount: 0,
        },
      ]),
      finish: jest.fn().mockResolvedValue(false),
    };
    const handler: DeliveryHandler = jest
      .fn()
      .mockRejectedValueOnce(new Error('private'))
      .mockResolvedValueOnce({ kind: 'suppressed' });
    expect(await dispatchBatch(queue, handler, new Date())).toEqual({
      claimed: 2,
      completed: 0,
      ambiguous: 1,
      leaseLost: 1,
    });
  });
  it('defers until quiet hours end without consuming a retry', async () => {
    const queue: DeliveryQueue = {
      claim: jest
        .fn()
        .mockResolvedValue([
          {
            id: 1,
            eventId: 1,
            channel: 'email',
            leaseToken: 'a',
            attemptCount: 9,
            retryCount: 0,
          },
        ]),
      finish: jest.fn().mockResolvedValue(true),
    };
    const handler: DeliveryHandler = jest
      .fn()
      .mockResolvedValue({
        kind: 'defer',
        until: new Date('2026-01-01T09:00:00Z'),
      });
    await dispatchBatch(queue, handler, new Date('2026-01-01T00:00:00Z'));
    expect(queue.finish).toHaveBeenCalledWith(1, 'a', {
      status: 'queued',
      reason: 'defer',
      nextAttemptAt: new Date('2026-01-01T09:00:00Z'),
    });
  });
});
