import { processReceiptBatch, ReceiptQueue } from './receipt-worker';

describe('push receipt processing', () => {
  it('records platform outcomes and defers receipts that are not ready', async () => {
    const queue: ReceiptQueue = {
      claim: jest.fn().mockResolvedValue([
        { id: 1, ticket: 'a', lease: 'lease-a' },
        { id: 2, ticket: 'b', lease: 'lease-b' },
      ]),
      record: jest.fn().mockResolvedValue(true),
      defer: jest.fn().mockResolvedValue(true),
    };
    const lookup = jest.fn().mockResolvedValue([
      { id: 'a', status: 'device_not_registered' },
      { id: 'b', status: 'pending' },
    ]);
    expect(await processReceiptBatch(queue, lookup)).toEqual({
      claimed: 2,
      recorded: 1,
      deferred: 1,
      failed: 0,
    });
    expect(queue.record).toHaveBeenCalledWith(1, 'a', 'device_not_registered');
    expect(queue.defer).toHaveBeenCalledWith(2, 'lease-b');
  });
  it('defers all claims when the provider lookup fails', async () => {
    const queue: ReceiptQueue = {
      claim: jest
        .fn()
        .mockResolvedValue([{ id: 1, ticket: 'a', lease: 'lease' }]),
      record: jest.fn(),
      defer: jest.fn().mockResolvedValue(true),
    };
    const lookup = jest
      .fn()
      .mockRejectedValue(new Error('private provider details'));
    expect(await processReceiptBatch(queue, lookup)).toEqual({
      claimed: 1,
      recorded: 0,
      deferred: 1,
      failed: 0,
    });
    expect(queue.record).not.toHaveBeenCalled();
  });
  it('does not record an unknown or mismatched provider response', async () => {
    const queue: ReceiptQueue = {
      claim: jest
        .fn()
        .mockResolvedValue([{ id: 1, ticket: 'a', lease: 'lease' }]),
      record: jest.fn(),
      defer: jest.fn().mockResolvedValue(true),
    };
    expect(
      await processReceiptBatch(queue, async () => [
        { id: 'other', status: 'accepted_by_platform' },
      ]),
    ).toEqual({ claimed: 1, recorded: 0, deferred: 1, failed: 0 });
    expect(queue.record).not.toHaveBeenCalled();
  });
});
