import { describe, expect, it } from "vitest";
import { meetsTarget, parseWishlistTarget, passesFilters, wishlistRetryAt } from "./wishlist";

describe("meetsTarget", () => {
  it("does not alert for an unset target, unknown price, or unavailable listing", () => {
    expect(meetsTarget({ currentPrice: 1, targetPrice: null, isAvailable: true })).toBe(false);
    expect(meetsTarget({ currentPrice: null, targetPrice: 10, isAvailable: true })).toBe(false);
    expect(meetsTarget({ currentPrice: 5, targetPrice: 10, isAvailable: false })).toBe(false);
  });
  it("price target met at or below", () => {
    expect(meetsTarget({ currentPrice: 0, targetPrice: 0, isAvailable: true })).toBe(true);
    expect(meetsTarget({ currentPrice: 10, targetPrice: 10, isAvailable: true })).toBe(true);
    expect(meetsTarget({ currentPrice: 10.01, targetPrice: 10, isAvailable: true })).toBe(false);
  });
});

describe("parseWishlistTarget", () => {
  it("distinguishes clearing, zero, and valid decimal amounts", () => {
    expect(parseWishlistTarget(" ")).toBeNull();
    expect(parseWishlistTarget("0")).toBe(0);
    expect(parseWishlistTarget("10,50")).toBe(10.5);
    expect(parseWishlistTarget(".50")).toBe(0.5);
    expect(parseWishlistTarget("99999999.99")).toBe(99999999.99);
  });
  it.each(["-1", "12.345", "1e2", "100000000", "abc"])("rejects %s", (price) => {
    expect(parseWishlistTarget(price)).toBeUndefined();
  });
});

it("calculates Retry-After deadlines from delta seconds or HTTP dates", () => {
  const now = Date.parse("Sun, 13 Dec 2026 19:00:00 GMT");
  expect(wishlistRetryAt("30", now)).toBe(now + 30_000);
  expect(wishlistRetryAt("Sun, 13 Dec 2026 19:00:30 GMT", now)).toBe(now + 30_000);
  expect(wishlistRetryAt("invalid", now)).toBe(now);
});

describe("passesFilters", () => {
  it("filters by max price and min discount", () => {
    expect(passesFilters({ salePrice: 20, savings: 50 }, 15)).toBe(false);
    expect(passesFilters({ salePrice: 20, savings: 50 }, undefined, 60)).toBe(false);
    expect(passesFilters({ salePrice: 20, savings: 50 }, 20, 50)).toBe(true);
  });
});
