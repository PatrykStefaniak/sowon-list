import { z } from "zod";
import { currencySchema, regionSchema } from "@/lib/store-catalog";
import { requestWithCsrf } from "@/lib/csrf-api";

const itemsPath = "/api/wishlist/items";
export const MAX_WISHLIST_BATCH_SIZE = 10;
const dateTimeSchema = z.iso.datetime({ offset: true });
const listingSchema = z.object({
  storeId: z.string(),
  productId: z.string(),
  region: regionSchema,
  title: z.string(),
  url: z.string(),
  currency: currencySchema,
  targetPrice: z.number().nullable(),
  addedAt: dateTimeSchema,
});

const wishlistItemSchema = listingSchema.extend({
  storeName: z.string(),
  coverUrl: z.string().nullable(),
  currentPrice: z.number().nullable(),
  isAvailable: z.boolean(),
  lastCheckedAt: dateTimeSchema.nullable(),
});

const addedItemSchema = listingSchema.extend({
  currentPrice: z.number(),
  status: z.enum(["added", "alreadyPresent"]),
});

const wishlistResponseSchema = z.object({ items: z.array(wishlistItemSchema) });
const addResponseSchema = z.object({ items: z.array(addedItemSchema) });
const wishlistErrorSchema = z.object({ itemIndex: z.int().nonnegative().optional() });

export type WishlistItem = z.infer<typeof wishlistItemSchema>;
export type WishlistListingKey = Pick<WishlistItem, "storeId" | "productId" | "region">;

export type WishlistAddOffer = {
  storeId: string;
  targetPrice?: number | null;
} & (
  | { dealId: string; productId?: never; region: "US" }
  | { productId: string; dealId?: never; region: string }
);

export class WishlistRequestError extends Error {
  constructor(
    readonly status: number,
    readonly itemIndex: number | undefined,
    readonly retryAfter: string | null,
  ) {
    super(`Wishlist request failed (HTTP ${status}).`);
  }
}

const requireSuccess = async (response: Response, succeeded = response.ok) => {
  if (succeeded) return;

  const body: unknown = await response.json().catch(() => undefined);
  const error = wishlistErrorSchema.safeParse(body);
  throw new WishlistRequestError(
    response.status,
    error.data?.itemIndex,
    response.headers.get("Retry-After"),
  );
};

const listingPath = ({ storeId, productId, region }: WishlistListingKey) =>
  `${itemsPath}?${new URLSearchParams({ storeId, productId, region })}`;

export const getWishlistItems = async (signal: AbortSignal) => {
  const response = await fetch(itemsPath, {
    cache: "no-store",
    headers: { Accept: "application/json" },
    signal,
  });
  await requireSuccess(response);
  return wishlistResponseSchema.parse(await response.json()).items;
};

export const addWishlistItems = async (
  offers: readonly WishlistAddOffer[],
  signal?: AbortSignal,
) => {
  if (offers.length < 1 || offers.length > MAX_WISHLIST_BATCH_SIZE) {
    throw new RangeError("A wishlist batch must contain 1–10 offers.");
  }

  const items = offers.map(({ storeId, dealId, productId, region, targetPrice }) => ({
    storeId,
    dealId,
    productId,
    region,
    targetPrice,
  }));
  const response = await requestWithCsrf(itemsPath, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items }),
    ...(signal && { signal }),
  });
  await requireSuccess(response);
  return addResponseSchema.parse(await response.json()).items;
};

export const updateWishlistTarget = async (
  key: WishlistListingKey,
  targetPrice: number | null,
  signal?: AbortSignal,
) => {
  const response = await requestWithCsrf(listingPath(key), {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ targetPrice }),
    ...(signal && { signal }),
  });
  await requireSuccess(response);
  return wishlistItemSchema.parse(await response.json());
};

export const deleteWishlistItem = async (
  key: WishlistListingKey,
  signal?: AbortSignal,
): Promise<void> => {
  const response = await requestWithCsrf(listingPath(key), {
    method: "DELETE",
    ...(signal && { signal }),
  });
  await requireSuccess(response, response.status === 204);
};
