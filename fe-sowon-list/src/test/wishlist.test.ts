import { describe, expect, it } from "vitest";
import { meetsTarget, passesFilters } from "../lib/wishlist";

describe("meetsTarget", () => {
  it("no targets never alerts", () => expect(meetsTarget({ price: 1, savings: 90 })).toBe(false));
  it("price target met at or below", () => {
    expect(meetsTarget({ price: 10, savings: 0, targetPrice: 10 })).toBe(true);
    expect(meetsTarget({ price: 10.01, savings: 0, targetPrice: 10 })).toBe(false);
  });
  it("needs both targets when both set", () => {
    expect(meetsTarget({ price: 5, savings: 40, targetPrice: 10, targetDiscount: 50 })).toBe(false);
    expect(meetsTarget({ price: 5, savings: 50, targetPrice: 10, targetDiscount: 50 })).toBe(true);
  });
});

describe("passesFilters", () => {
  it("filters by max price and min discount", () => {
    expect(passesFilters({ salePrice: 20, savings: 50 }, 15)).toBe(false);
    expect(passesFilters({ salePrice: 20, savings: 50 }, undefined, 60)).toBe(false);
    expect(passesFilters({ salePrice: 20, savings: 50 }, 20, 50)).toBe(true);
  });
});
