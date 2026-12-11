import { PushQueueAdapter } from './push-queue';

const parent = { id: 1, lease: 'parent' };
const device = { id: 2, lease: 'child', retryCount: 0 };
const context = {
  enabled: true,
  channel_selected: true,
  destination_verified: true,
  consent_granted: true,
  kind: 'price_drop',
  baseline_minor: 10000,
  threshold_percent: 20,
  observed_at: '2026-01-01T12:00:00Z',
  stock: 'in_stock',
  store_eligible: true,
  current_price_minor: 8000,
  quiet_time_zone: null,
  quiet_start_minute: null,
  quiet_end_minute: null,
};
describe('push queue adapter', () => {
  it('loads a verified send-time message from the fenced device payload', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValue({
        data: { token: 'ExpoPushToken[test]', product_name: 'Shoes', context },
        error: null,
      });
    const q = new PushQueueAdapter(
      { admin: { rpc } } as never,
      (now) => now,
      () => new Date('2026-01-01T12:01:00Z'),
    );
    const result = await q.loadMessage(parent, device);
    expect(result.kind).toBe('ready');
    if (result.kind === 'ready')
      expect(result.message).toEqual({
        to: 'ExpoPushToken[test]',
        title: 'Price drop',
        body: expect.stringContaining('Shoes'),
      });
    expect(rpc).toHaveBeenCalledWith('get_product_alert_push_payload', {
      p_id: 2,
      p_parent_lease: 'parent',
      p_child_lease: 'child',
    });
  });
  it('suppresses a missing payload and rejects malformed content', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: { token: 'bad', product_name: 'Shoes', context },
        error: null,
      });
    const q = new PushQueueAdapter({ admin: { rpc } } as never, (now) => now);
    expect(await q.loadMessage(parent, device)).toEqual({ kind: 'suppressed' });
    await expect(q.loadMessage(parent, device)).rejects.toThrow(
      'Invalid push payload',
    );
  });
});
