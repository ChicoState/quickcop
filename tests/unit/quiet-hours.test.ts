import { nextAllowedTime } from "../../apps/alerts/quiet-hours";

describe("channel quiet hours", () => {
  it("delays an overnight quiet period until its local end time", () => {
    const result = nextAllowedTime(new Date("2026-06-01T05:30:00Z"), {
      timeZone: "America/Los_Angeles",
      startMinute: 22 * 60,
      endMinute: 7 * 60,
    });
    expect(result.toISOString()).toBe("2026-06-01T14:00:00.000Z");
  });

  it("does not delay an allowed time", () => {
    const now = new Date("2026-06-01T20:00:00Z");
    expect(
      nextAllowedTime(now, {
        timeZone: "America/Los_Angeles",
        startMinute: 1320,
        endMinute: 420,
      }),
    ).toEqual(now);
  });

  it("handles spring daylight saving time using the actual local clock", () => {
    const result = nextAllowedTime(new Date("2026-03-08T09:30:00Z"), {
      timeZone: "America/Los_Angeles",
      startMinute: 60,
      endMinute: 180,
    });
    expect(result.toISOString()).toBe("2026-03-08T10:00:00.000Z");
  });

  it("rejects empty or invalid quiet-hour ranges", () => {
    expect(() =>
      nextAllowedTime(new Date(), {
        timeZone: "UTC",
        startMinute: 0,
        endMinute: 0,
      }),
    ).toThrow();
    expect(() =>
      nextAllowedTime(new Date(), {
        timeZone: "UTC",
        startMinute: -1,
        endMinute: 60,
      }),
    ).toThrow();
  });
});
