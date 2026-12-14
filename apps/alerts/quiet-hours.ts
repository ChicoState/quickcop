export interface QuietHours {
  timeZone: string;
  /** Minutes after midnight, inclusive. */
  startMinute: number;
  /** Minutes after midnight, exclusive. */
  endMinute: number;
}

/** Returns the first allowed minute, interpreting quiet hours in the given time zone. */
export function nextAllowedTime(now: Date, hours: QuietHours): Date {
  if (
    !Number.isFinite(now.getTime()) ||
    !Number.isInteger(hours.startMinute) ||
    hours.startMinute < 0 ||
    hours.startMinute >= 1440 ||
    !Number.isInteger(hours.endMinute) ||
    hours.endMinute < 0 ||
    hours.endMinute >= 1440 ||
    hours.startMinute === hours.endMinute
  ) {
    throw new RangeError("Invalid quiet hours");
  }
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: hours.timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const isQuiet = (time: Date): boolean => {
    const parts = formatter.formatToParts(time);
    const hour = Number(parts.find((part) => part.type === "hour")?.value);
    const minute = Number(parts.find((part) => part.type === "minute")?.value);
    const local = hour * 60 + minute;
    return hours.startMinute < hours.endMinute
      ? local >= hours.startMinute && local < hours.endMinute
      : local >= hours.startMinute || local < hours.endMinute;
  };
  if (!isQuiet(now)) return new Date(now);
  const nextMinute = Math.floor(now.getTime() / 60000) * 60000 + 60000;
  // A two-day bound accommodates overnight intervals and daylight-saving transitions.
  for (let offset = 0; offset < 48 * 60; offset++) {
    const candidate = new Date(nextMinute + offset * 60000);
    if (!isQuiet(candidate)) return candidate;
  }
  throw new RangeError("No allowed time found");
}
