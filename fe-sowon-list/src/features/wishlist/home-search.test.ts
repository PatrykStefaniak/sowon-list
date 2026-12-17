import { describe, expect, it } from "vitest";
import { getSearchIdentity, validateHomeSearch } from "./home-search";

describe("validateHomeSearch", () => {
  it("normalizes the title and store order before identifying a search", () => {
    const first = validateHomeSearch({ q: " game ", stores: ["steam", "gog", "steam"] });
    const second = validateHomeSearch({ q: "game", stores: ["gog", "steam"] });

    expect(first).toEqual({ q: "game", stores: ["gog", "steam"] });
    expect(getSearchIdentity(first.q, first.stores ?? [])).toBe(
      getSearchIdentity(second.q, second.stores ?? []),
    );
  });

  it("treats missing countries as US and separates identical submissions by country", () => {
    expect(validateHomeSearch({ region: "pl" }).region).toBe("PL");
    expect(getSearchIdentity("game", [])).toBe(getSearchIdentity("game", [], "US"));
    expect(getSearchIdentity("game", [], "ES")).not.toBe(getSearchIdentity("game", [], "DE"));
  });

  it("drops malformed parameters without losing valid filters", () => {
    const search = validateHomeSearch({ q: " ", stores: [""], maxPrice: 0, minDiscount: 95 });
    expect(search.q).toBeUndefined();
    expect(search.stores).toBeUndefined();
    expect(search.maxPrice).toBe(0);
    expect(search.minDiscount).toBe(95);
  });

  it("rejects negative prices and discounts outside five-point increments", () => {
    const search = validateHomeSearch({ maxPrice: -1, minDiscount: 12 });
    expect(search.maxPrice).toBeUndefined();
    expect(search.minDiscount).toBeUndefined();
  });
});
