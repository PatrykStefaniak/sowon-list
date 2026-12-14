import type { Deal } from "@/lib/deals-api";
import {
  WishlistRequestError,
  type WishlistItem,
  type WishlistListingKey,
} from "@/lib/wishlist-api";

export const wishlistListingId = ({ storeId, productId, region }: WishlistListingKey) =>
  JSON.stringify([storeId, productId, region]);

export const dealListingId = ({ storeId, gameID, region }: Deal) =>
  wishlistListingId({ storeId, productId: gameID, region });

export const meetsTarget = ({
  currentPrice,
  targetPrice,
  isAvailable,
}: Pick<WishlistItem, "currentPrice" | "targetPrice" | "isAvailable">) =>
  isAvailable && currentPrice !== null && targetPrice !== null && currentPrice <= targetPrice;

export const parseWishlistTarget = (value: string): number | null | undefined => {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(trimmed)) return undefined;
  const amount = Number(trimmed);
  return amount <= 99999999.99 ? amount : undefined;
};

export const wishlistWriteMessage = (error: unknown, fallback: string) => {
  if (!(error instanceof WishlistRequestError)) return fallback;
  if (error.status === 401) return "Your session expired. Sign in again to change your wishlist.";
  if (error.status === 403)
    return "Could not authorize the change. Check your session and try again.";
  return fallback;
};

export const wishlistRetryAt = (retryAfter: string | null, now: number) => {
  if (!retryAfter) return now;
  const value = retryAfter.trim();
  const until = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value);
  return Number.isFinite(until) ? Math.max(now, until) : now;
};

/** Search-result filter: max price and minimum discount, each optional. */
export const passesFilters = (
  d: { salePrice: number; savings: number },
  maxPrice?: number,
  minDiscount?: number,
) => {
  if (maxPrice !== undefined && d.salePrice > maxPrice) return false;
  if (minDiscount !== undefined && d.savings < minDiscount) return false;
  return true;
};
