export type ObservationInput =
  | { ok: false }
  | { ok: true; available: boolean | null; priceMinor: number | null };

export type Observation = {
  stock: "unknown" | "in_stock" | "out_of_stock";
  priceMinor: number | null;
};

/** A source failure cannot be used as evidence that a store is out of stock. */
export function normalizeObservation(input: ObservationInput): Observation {
  if (!input.ok) return { stock: "unknown", priceMinor: null };
  const priceMinor =
    input.priceMinor !== null &&
    Number.isSafeInteger(input.priceMinor) &&
    input.priceMinor > 0
      ? input.priceMinor
      : null;
  return {
    stock:
      input.available === null
        ? "unknown"
        : input.available
          ? "in_stock"
          : "out_of_stock",
    priceMinor,
  };
}
