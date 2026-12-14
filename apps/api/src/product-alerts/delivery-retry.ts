type RetryInput = {
  attempt: number;
  statusCode: number | null;
  now: Date;
  random: number;
  retryAfterSeconds?: number;
};

/** Full-jitter backoff for transient failures; null means do not retry. */
export function nextDeliveryRetry(input: RetryInput): Date | null {
  if (
    !Number.isInteger(input.attempt) ||
    input.attempt < 1 ||
    !Number.isFinite(input.now.getTime()) ||
    !Number.isFinite(input.random) ||
    input.random < 0 ||
    input.random > 1 ||
    (input.retryAfterSeconds !== undefined &&
      (!Number.isFinite(input.retryAfterSeconds) ||
        input.retryAfterSeconds < 0))
  ) {
    throw new RangeError('Invalid retry input');
  }
  if (input.attempt >= 5) return null;
  const status = input.statusCode;
  if (
    status !== null &&
    status !== 408 &&
    status !== 429 &&
    (status < 500 || status > 599)
  )
    return null;
  const exponential =
    Math.min(30 * 2 ** (input.attempt - 1), 3600) * input.random;
  const delay = Math.max(exponential, input.retryAfterSeconds ?? 0);
  const result = new Date(input.now.getTime() + delay * 1000);
  if (!Number.isFinite(result.getTime()))
    throw new RangeError('Invalid retry time');
  return result;
}
