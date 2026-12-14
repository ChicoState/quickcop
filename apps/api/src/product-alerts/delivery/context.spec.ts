import { createContextLoader } from './context';
import type { ClaimedDelivery } from './dispatch';

const delivery: ClaimedDelivery = {
  id: 1,
  eventId: 2,
  channel: 'push',
  leaseToken: 'token',
  attemptCount: 1,
  retryCount: 0,
};
const row = {
  enabled: true,
  channel_selected: true,
  destination_verified: false,
  consent_granted: false,
  kind: 'price_drop',
  baseline_minor: 10000,
  threshold_percent: 20,
  observed_at: '2026-01-01T12:00:00Z',
  stock: 'in_stock',
  store_eligible: true,
  current_price_minor: 8000,
  quiet_time_zone: 'America/Los_Angeles',
  quiet_start_minute: 1320,
  quiet_end_minute: 420,
};

describe('delivery context loader', () => {
  it('loads only using the fenced lease and calculates channel quiet hours', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: row, error: null });
    const allowed = new Date('2026-01-01T15:00:00Z');
    const quiet = jest.fn().mockReturnValue(allowed);
    const now = new Date('2026-01-01T12:05:00Z');
    const load = createContextLoader({ admin: { rpc } } as never, quiet);
    const result = await load(delivery);
    expect(rpc).toHaveBeenCalledWith('get_alert_delivery_context', {
      p_id: 1,
      p_lease_token: 'token',
    });
    expect(result.allowedAt?.(now)).toEqual(allowed);
    expect(quiet).toHaveBeenCalledWith(now, {
      timeZone: 'America/Los_Angeles',
      startMinute: 1320,
      endMinute: 420,
    });

    expect(result.snapshot.destinationVerified).toBe(false);
    expect(result.snapshot.currentPriceMinor).toBe(8000);
  });
  it('fails closed on missing leases or invalid quiet hours', async () => {
    const rpc = jest
      .fn()
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({
        data: { ...row, quiet_end_minute: null },
        error: null,
      });
    const load = createContextLoader({ admin: { rpc } } as never, jest.fn());
    await expect(load(delivery)).rejects.toThrow(
      'Delivery context unavailable',
    );
    await expect(load(delivery)).rejects.toThrow('Invalid delivery context');
  });
});
