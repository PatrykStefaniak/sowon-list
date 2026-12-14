import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addWishlistItems,
  deleteWishlistItem,
  getWishlistItems,
  updateWishlistTarget,
} from "@/lib/wishlist-api";

const itemsPath = "/api/wishlist/items";
const listingPath = `${itemsPath}?storeId=cheapshark%3A2&productId=id%2B%2F%25%3D%3F%26&region=US`;
const fetchMock = vi.fn<typeof fetch>();
const csrfResponse = (token = "fresh-token") => Response.json({ headerName: "X-Test-Csrf", token });

const listing = {
  storeId: "cheapshark:2",
  productId: "id+/%=?&",
  region: "US",
  title: "Example Game",
  url: "https://www.cheapshark.com/redirect?dealID=example%3D",
  currency: "USD",
  targetPrice: null,
  addedAt: "2026-12-13T19:00:00.123456+00:00",
};

const wishlistItem = {
  ...listing,
  storeName: "GamersGate",
  coverUrl: null,
  currentPrice: null,
  isAvailable: false,
  lastCheckedAt: null,
};

const offer = { storeId: listing.storeId, dealId: "example%2B%2F%3D", region: "US" } as const;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => vi.unstubAllGlobals());

describe("wishlist API", () => {
  it("loads stored items in server order without requesting CSRF", async () => {
    const older = { ...wishlistItem, productId: "older", addedAt: "2026-12-12T19:00:00Z" };
    const items = [wishlistItem, older];
    const signal = new AbortController().signal;
    fetchMock.mockResolvedValueOnce(Response.json({ items }));

    await expect(getWishlistItems(signal)).resolves.toEqual(items);
    expect(fetchMock).toHaveBeenCalledExactlyOnceWith(itemsPath, {
      cache: "no-store",
      headers: { Accept: "application/json" },
      signal,
    });
  });

  it("distinguishes an empty wishlist from a signed-out request with no error body", async () => {
    const signal = new AbortController().signal;
    fetchMock
      .mockResolvedValueOnce(Response.json({ items: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));

    await expect(getWishlistItems(signal)).resolves.toEqual([]);
    await expect(getWishlistItems(signal)).rejects.toMatchObject({ status: 401 });
  });

  it("rejects a partial add result as a full wishlist item", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({ items: [{ ...listing, currentPrice: 12.99, status: "added" }] }),
    );

    await expect(getWishlistItems(new AbortController().signal)).rejects.toMatchObject({
      name: "ZodError",
    });
  });

  it.each([
    [201, "added"],
    [200, "alreadyPresent"],
  ])("posts exact deal IDs and accepts HTTP %i with status %s", async (status, addStatus) => {
    const items = [{ ...listing, currentPrice: 12.99, status: addStatus }];
    const offerWithTarget = { ...offer, dealId: "another%3D", targetPrice: 0 };
    fetchMock
      .mockResolvedValueOnce(csrfResponse())
      .mockResolvedValueOnce(Response.json({ items }, { status }));

    await expect(addWishlistItems([offer, offerWithTarget])).resolves.toEqual(items);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/auth/csrf", {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, itemsPath, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "X-Test-Csrf": "fresh-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ items: [offer, offerWithTarget] }),
    });
  });

  it("rejects empty or oversized batches without making a request", async () => {
    const tooMany = Array.from({ length: 11 }, () => offer);

    await expect(addWishlistItems([])).rejects.toBeInstanceOf(RangeError);
    await expect(addWishlistItems(tooMany)).rejects.toBeInstanceOf(RangeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([0, 15.25, null])(
    "PATCHes the encoded listing key with target %s",
    async (targetPrice) => {
      const item = { ...wishlistItem, targetPrice };
      fetchMock.mockResolvedValueOnce(csrfResponse()).mockResolvedValueOnce(Response.json(item));

      await expect(updateWishlistTarget(wishlistItem, targetPrice)).resolves.toEqual(item);
      expect(fetchMock).toHaveBeenNthCalledWith(2, listingPath, {
        method: "PATCH",
        headers: {
          Accept: "application/json",
          "X-Test-Csrf": "fresh-token",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ targetPrice }),
      });
    },
  );

  it("deletes without a request or response body and fetches a fresh token for each write", async () => {
    fetchMock
      .mockResolvedValueOnce(csrfResponse("first"))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(csrfResponse("second"))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(deleteWishlistItem(wishlistItem)).resolves.toBeUndefined();
    await expect(deleteWishlistItem(wishlistItem)).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenNthCalledWith(2, listingPath, {
      method: "DELETE",
      headers: { Accept: "application/json", "X-Test-Csrf": "first" },
    });
    expect(fetchMock).toHaveBeenNthCalledWith(4, listingPath, {
      method: "DELETE",
      headers: { Accept: "application/json", "X-Test-Csrf": "second" },
    });
  });

  it("does not send a mutation when CSRF acquisition fails", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));

    await expect(deleteWishlistItem(wishlistItem)).rejects.toThrow("Could not get a CSRF token.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("preserves a zero-based item index from a failed batch", async () => {
    fetchMock
      .mockResolvedValueOnce(csrfResponse())
      .mockResolvedValueOnce(Response.json({ itemIndex: 0, detail: "Conflict" }, { status: 409 }));

    await expect(addWishlistItems([offer])).rejects.toMatchObject({
      status: 409,
      itemIndex: 0,
      retryAfter: null,
    });
  });

  it("preserves Retry-After even when the error body is not JSON", async () => {
    fetchMock
      .mockResolvedValueOnce(csrfResponse())
      .mockResolvedValueOnce(
        new Response("Unavailable", { status: 503, headers: { "Retry-After": "30" } }),
      );

    await expect(addWishlistItems([offer])).rejects.toMatchObject({
      status: 503,
      retryAfter: "30",
    });
  });
});
