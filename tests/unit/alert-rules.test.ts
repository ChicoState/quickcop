import {
  evaluatePrice,
  evaluateRestock,
  lowestEligiblePrice,
} from "../../apps/alerts/rules";

describe("price alerts", () => {
  it("uses only fresh in-stock offers from non-blacklisted stores", () => {
    expect(
      lowestEligiblePrice(
        [
          { storeId: "a", price: 70, inStock: true, fresh: true },
          { storeId: "b", price: 80, inStock: true, fresh: true },
          { storeId: "c", price: 50, inStock: false, fresh: true },
          { storeId: "d", price: 40, inStock: true, fresh: false },
        ],
        new Set(["a"]),
      ),
    ).toEqual({ storeId: "b", price: 80 });
  });

  it("alerts at the target and on each new low without a cooldown", () => {
    const initial = { armed: true, lastEventPrice: null };
    const first = evaluatePrice(10000, 20, 8000, initial);
    expect(first.notify).toBe(true);
    const lower = evaluatePrice(10000, 20, 7900, first.state);
    expect(lower.notify).toBe(true);
    expect(evaluatePrice(10000, 20, 7950, lower.state).notify).toBe(false);
    expect(evaluatePrice(10000, 20, 7800, lower.state).notify).toBe(true);
  });

  it("rearms only above target plus two percent of baseline", () => {
    const first = evaluatePrice(10000, 20, 8000, {
      armed: true,
      lastEventPrice: null,
    });
    expect(evaluatePrice(10000, 20, 8200, first.state).state.armed).toBe(false);
    const rearmed = evaluatePrice(10000, 20, 8201, first.state);
    expect(rearmed.state.armed).toBe(true);
    expect(evaluatePrice(10000, 20, 8000, rearmed.state).notify).toBe(true);
  });

  it("does not change state when no eligible price is available", () => {
    const state = { armed: false, lastEventPrice: 7500 };
    expect(evaluatePrice(10000, 20, null, state)).toEqual({
      notify: false,
      state,
    });
  });
});

describe("restock alerts", () => {
  it("only alerts on an out-of-stock to in-stock transition", () => {
    expect(evaluateRestock("unknown", "in_stock")).toBe(false);
    expect(evaluateRestock("in_stock", "in_stock")).toBe(false);
    expect(evaluateRestock("out_of_stock", "in_stock")).toBe(true);
    expect(evaluateRestock("out_of_stock", "unknown")).toBe(false);
  });
});
