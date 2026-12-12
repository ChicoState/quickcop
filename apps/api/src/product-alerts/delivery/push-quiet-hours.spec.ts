import { nextAllowedTime } from './push-quiet-hours';

describe('push quiet hours', () => {
  it('waits until the local end of an overnight quiet period', () => {
    expect(
      nextAllowedTime(new Date('2026-06-01T05:30:00Z'), {
        timeZone: 'America/Los_Angeles',
        startMinute: 1320,
        endMinute: 420,
      }).toISOString(),
    ).toBe('2026-06-01T14:00:00.000Z');
  });
  it('handles the spring daylight-saving transition', () => {
    expect(
      nextAllowedTime(new Date('2026-03-08T09:30:00Z'), {
        timeZone: 'America/Los_Angeles',
        startMinute: 60,
        endMinute: 180,
      }).toISOString(),
    ).toBe('2026-03-08T10:00:00.000Z');
  });
});
