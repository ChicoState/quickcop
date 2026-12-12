import { nextDeliveryRetry } from './delivery-retry';

describe('delivery retries', () => {
  const now = new Date('2026-12-09T12:00:00.000Z');
  it('retries transient errors with a bounded backoff', () => {
    expect(
      nextDeliveryRetry({ attempt: 1, statusCode: 503, now, random: 0.5 }),
    ).toEqual(new Date('2026-12-09T12:00:15.000Z'));
    expect(
      nextDeliveryRetry({ attempt: 2, statusCode: 429, now, random: 1 }),
    ).toEqual(new Date('2026-12-09T12:01:00.000Z'));
  });
  it('does not retry permanent errors or exhausted attempts', () => {
    expect(
      nextDeliveryRetry({ attempt: 1, statusCode: 400, now, random: 0.5 }),
    ).toBeNull();
    expect(
      nextDeliveryRetry({ attempt: 5, statusCode: 503, now, random: 0.5 }),
    ).toBeNull();
  });
  it('honors a provider retry-after duration', () => {
    expect(
      nextDeliveryRetry({
        attempt: 1,
        statusCode: 429,
        retryAfterSeconds: 120,
        now,
        random: 0,
      }),
    ).toEqual(new Date('2026-12-09T12:02:00.000Z'));
  });
});
