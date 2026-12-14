import { normalizeObservation } from "../../apps/alerts/observation";

describe("product observations", () => {
  it("preserves a confirmed out-of-stock state", () => {
    expect(
      normalizeObservation({ ok: true, available: false, priceMinor: 2999 }),
    ).toEqual({ stock: "out_of_stock", priceMinor: 2999 });
  });

  it("treats a failed request as unknown rather than out of stock", () => {
    expect(normalizeObservation({ ok: false })).toEqual({
      stock: "unknown",
      priceMinor: null,
    });
  });

  it("does not accept an invalid price or missing availability as a valid observation", () => {
    expect(
      normalizeObservation({ ok: true, available: null, priceMinor: -1 }),
    ).toEqual({ stock: "unknown", priceMinor: null });
  });
});
