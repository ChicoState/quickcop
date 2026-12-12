import { createDeliveryHandler } from './handler';
import type { ClaimedDelivery } from './dispatch';
import type { DeliverySnapshot } from './eligibility';

const delivery: ClaimedDelivery = {
  id: 1,
  eventId: 2,
  channel: 'push',
  leaseToken: 'lease',
  attemptCount: 1,
  retryCount: 0,
};
const snapshot: DeliverySnapshot = {
  enabled: true,
  channelSelected: true,
  destinationVerified: true,
  consentGranted: true,
  observedAt: new Date('2026-01-01T12:00:00Z'),
  stock: 'in_stock',
  storeEligible: true,
  kind: 'price_drop',
  currentPriceMinor: 8000,
  baselineMinor: 10000,
  thresholdPercent: 20,
};
const now = new Date('2026-01-01T12:05:00Z');

describe('delivery handler', () => {
  it('loads current state and only sends an eligible delivery', async () => {
    const load = jest.fn().mockResolvedValue({ snapshot, allowedAt: null });
    const send = jest.fn().mockResolvedValue({
      kind: 'accepted',
      providerMessageId: 'provider-id',
    });
    const handler = createDeliveryHandler(load, send, () => now);
    expect(await handler(delivery)).toEqual({
      kind: 'accepted',
      providerMessageId: 'provider-id',
    });
    expect(load).toHaveBeenCalledWith(delivery);
    expect(send).toHaveBeenCalledWith(delivery, snapshot);
  });
  it('does not send suppressed, expired, or quiet deliveries', async () => {
    const send = jest.fn();
    for (const state of [
      {
        snapshot: { ...snapshot, consentGranted: false },
        allowedAt: null,
        expected: { kind: 'suppressed' },
      },
      {
        snapshot: { ...snapshot, stock: 'out_of_stock' as const },
        allowedAt: null,
        expected: { kind: 'expired' },
      },
      {
        snapshot,
        allowedAt: () => new Date('2026-01-01T13:00:00Z'),
        expected: { kind: 'defer', until: new Date('2026-01-01T13:00:00Z') },
      },
    ]) {
      const handler = createDeliveryHandler(
        async () => state,
        send,
        () => now,
      );
      expect(await handler(delivery)).toEqual(state.expected);
    }
    expect(send).not.toHaveBeenCalled();
  });
  it('does not send if current state cannot be loaded', async () => {
    const send = jest.fn();
    const handler = createDeliveryHandler(
      async () => {
        throw new Error('unavailable');
      },
      send,
      () => now,
    );
    await expect(handler(delivery)).rejects.toThrow('unavailable');
    expect(send).not.toHaveBeenCalled();
  });
  it('fails closed when quiet-hour state is missing', async () => {
    const send = jest.fn();
    const handler = createDeliveryHandler(
      async () => ({ snapshot }) as never,
      send,
      () => now,
    );
    await expect(handler(delivery)).rejects.toThrow(
      'Missing quiet hours state',
    );
    expect(send).not.toHaveBeenCalled();
  });
});

it('calculates quiet hours at the decision time after loading', async () => {
  const send = jest.fn();
  const boundary = new Date('2026-01-01T12:06:00Z');
  const quiet = jest.fn((at: Date) =>
    at >= boundary ? new Date('2026-01-01T13:00:00Z') : at,
  );
  const handler = createDeliveryHandler(
    async () => ({ snapshot, allowedAt: quiet }) as never,
    send,
    () => boundary,
  );
  expect(await handler(delivery)).toEqual({
    kind: 'defer',
    until: new Date('2026-01-01T13:00:00Z'),
  });
  expect(quiet).toHaveBeenCalledWith(boundary);
  expect(send).not.toHaveBeenCalled();
});
