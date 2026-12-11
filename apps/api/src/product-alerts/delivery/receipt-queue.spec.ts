import { ReceiptQueueAdapter } from './receipt-queue';

describe('receipt queue adapter', () => {
  it('reads a bounded claim and completes receipt lookups through server functions', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            id: 4,
            provider_message_id: 'ticket',
            receipt_lease_token: 'lease',
          },
        ],
        error: null,
      })
      .mockResolvedValue({ data: true, error: null });
    const queue = new ReceiptQueueAdapter({ admin: { rpc } } as never);
    expect(await queue.claim()).toEqual([
      { id: 4, ticket: 'ticket', lease: 'lease' },
    ]);
    expect(await queue.record(4, 'ticket', 'accepted_by_platform')).toBe(true);
    expect(await queue.defer(4, 'lease')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('claim_product_alert_push_receipts', {
      p_limit: 100,
    });
    expect(rpc).toHaveBeenCalledWith('record_product_alert_push_receipt', {
      p_id: 4,
      p_ticket: 'ticket',
      p_status: 'accepted_by_platform',
    });
  });
  it('does not leak malformed or provider error data', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValue({
        data: [{ id: 4, provider_message_id: 'private' }],
        error: null,
      });
    const queue = new ReceiptQueueAdapter({ admin: { rpc } } as never);
    await expect(queue.claim()).rejects.toThrow('Invalid receipt claim');
  });
});
