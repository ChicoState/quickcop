/** Trusted, freshly loaded state for one delivery. This does not load or lock data. */
export interface DeliverySnapshot {
  enabled: boolean;
  channelSelected: boolean;
  destinationVerified: boolean;
  consentGranted: boolean;
  observedAt: Date;
  stock: 'in_stock' | 'out_of_stock' | 'unknown';
  storeEligible: boolean;
  kind: 'price_drop' | 'restock';
  currentPriceMinor?: number;
  baselineMinor?: number;
  thresholdPercent?: number;
}

type Decision =
  | { kind: 'eligible' }
  | { kind: 'suppressed' }
  | { kind: 'expired' }
  | { kind: 'defer'; until: Date };

/** The caller must reload and recheck the snapshot immediately before sending. */
export function assessDelivery(
  snapshot: DeliverySnapshot,
  now: Date,
  allowedAt: Date = now,
): Decision {
  if (!Number.isFinite(now.getTime()) || !Number.isFinite(allowedAt.getTime()))
    throw new RangeError('Invalid delivery time');
  if (
    snapshot.enabled !== true ||
    snapshot.channelSelected !== true ||
    snapshot.destinationVerified !== true ||
    snapshot.consentGranted !== true
  )
    return { kind: 'suppressed' };
  const age = now.getTime() - snapshot.observedAt.getTime();
  if (
    !Number.isFinite(age) ||
    age < 0 ||
    age > 15 * 60_000 ||
    snapshot.stock !== 'in_stock' ||
    snapshot.storeEligible !== true
  )
    return { kind: 'expired' };
  if (snapshot.kind === 'price_drop') {
    const price = snapshot.currentPriceMinor;
    const baseline = snapshot.baselineMinor;
    const threshold = snapshot.thresholdPercent;
    if (
      !Number.isSafeInteger(price) ||
      !Number.isSafeInteger(baseline) ||
      !Number.isInteger(threshold) ||
      price! <= 0 ||
      baseline! <= 0 ||
      threshold! < 1 ||
      threshold! > 100
    )
      throw new RangeError('Invalid price state');
    if (BigInt(price!) * 100n > BigInt(baseline!) * BigInt(100 - threshold!))
      return { kind: 'expired' };
  } else if (snapshot.kind !== 'restock') {
    throw new RangeError('Invalid alert kind');
  }
  return allowedAt > now
    ? { kind: 'defer', until: new Date(allowedAt) }
    : { kind: 'eligible' };
}
