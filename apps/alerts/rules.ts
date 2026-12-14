/** Pure alert rules. Amounts are positive integer currency minor units. */
export interface Offer {
  storeId: string;
  price: number;
  inStock: boolean;
  fresh: boolean;
}

export interface PriceState {
  armed: boolean;
  lastEventPrice: number | null;
}

export function lowestEligiblePrice(
  offers: readonly Offer[],
  blacklistedStores: ReadonlySet<string>,
): { storeId: string; price: number } | null {
  let lowest: { storeId: string; price: number } | null = null;
  for (const offer of offers) {
    if (
      !offer.fresh ||
      !offer.inStock ||
      blacklistedStores.has(offer.storeId) ||
      !Number.isSafeInteger(offer.price) ||
      offer.price <= 0
    )
      continue;
    if (lowest === null || offer.price < lowest.price) {
      lowest = { storeId: offer.storeId, price: offer.price };
    }
  }
  return lowest;
}

/** Threshold is an integer percentage between 1 and 100, inclusive. */
export function evaluatePrice(
  baseline: number,
  thresholdPercent: number,
  price: number | null,
  state: PriceState,
): { notify: boolean; state: PriceState } {
  if (
    !Number.isSafeInteger(baseline) ||
    baseline <= 0 ||
    !Number.isInteger(thresholdPercent) ||
    thresholdPercent < 1 ||
    thresholdPercent > 100 ||
    (price !== null && (!Number.isSafeInteger(price) || price <= 0))
  ) {
    throw new RangeError("Invalid price alert input");
  }
  if (price === null) return { notify: false, state };

  // BigInt avoids rounding and overflow in threshold comparisons.
  const current = BigInt(price) * 100n;
  const target = BigInt(baseline) * BigInt(100 - thresholdPercent);
  if (current > target + BigInt(baseline) * 2n) {
    return { notify: false, state: { ...state, armed: true } };
  }
  if (
    current <= target &&
    (state.armed ||
      state.lastEventPrice === null ||
      price < state.lastEventPrice)
  ) {
    return { notify: true, state: { armed: false, lastEventPrice: price } };
  }
  return { notify: false, state };
}

export function evaluateRestock(
  previous: "unknown" | "in_stock" | "out_of_stock",
  current: "unknown" | "in_stock" | "out_of_stock",
): boolean {
  return previous === "out_of_stock" && current === "in_stock";
}
