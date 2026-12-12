import { assessDelivery, type DeliverySnapshot } from './eligibility';

const base: DeliverySnapshot = {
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

describe('send-time delivery eligibility', () => {
  it('allows a fresh eligible price at the exact threshold', () => {
    expect(assessDelivery(base, now)).toEqual({ kind: 'eligible' });
  });
  it('suppresses revoked consent, disabled alerts, or unverified destinations', () => {
    for (const changes of [
      { enabled: false },
      { channelSelected: false },
      { destinationVerified: false },
      { consentGranted: false },
    ]) {
      expect(assessDelivery({ ...base, ...changes }, now)).toEqual({
        kind: 'suppressed',
      });
    }
  });
  it('expires stale, future, out of stock, ineligible, or above-target observations', () => {
    for (const changes of [
      { observedAt: new Date('2026-01-01T11:44:59Z') },
      { observedAt: new Date('2026-01-01T12:06:00Z') },
      { stock: 'out_of_stock' as const },
      { storeEligible: false },
      { currentPriceMinor: 8001 },
    ])
      expect(assessDelivery({ ...base, ...changes }, now)).toEqual({
        kind: 'expired',
      });
  });
  it('checks restock state and returns the next quiet-hours boundary', () => {
    const restock: DeliverySnapshot = { ...base, kind: 'restock' };
    expect(
      assessDelivery(restock, now, new Date('2026-01-01T13:00:00Z')),
    ).toEqual({ kind: 'defer', until: new Date('2026-01-01T13:00:00Z') });
    expect(assessDelivery({ ...restock, stock: 'unknown' }, now)).toEqual({
      kind: 'expired',
    });
  });
  it('rejects invalid price inputs and invalid clocks', () => {
    expect(() => assessDelivery({ ...base, baselineMinor: 0 }, now)).toThrow();
    expect(() => assessDelivery(base, new Date('invalid'))).toThrow();
  });
});
