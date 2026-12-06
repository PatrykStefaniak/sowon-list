import { z } from "zod";

const wishItemSchema = z.object({
  dealID: z.string().refine((id) => {
    try {
      decodeURIComponent(id);
      return true;
    } catch {
      return false;
    }
  }),
  title: z.string(),
  storeID: z.string(),
  thumb: z.string(),
  price: z.number(),
  normalPrice: z.number(),
  savings: z.number(),
  targetPrice: z.number().optional(),
  targetDiscount: z.number().optional(),
});

export type WishItem = z.infer<typeof wishItemSchema>;

/** An item hits its target when every target the user set is met. No targets = no alert. */
export const meetsTarget = (
  item: Pick<WishItem, "price" | "savings" | "targetPrice" | "targetDiscount">,
): boolean => {
  if (item.targetPrice === undefined && item.targetDiscount === undefined) return false;
  if (item.targetPrice !== undefined && item.price > item.targetPrice) return false;
  if (item.targetDiscount !== undefined && item.savings < item.targetDiscount) return false;
  return true;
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

const key = "sowon-wishlist";

export const loadWishlist = (): WishItem[] => {
  if (typeof window === "undefined") return [];
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(key) ?? "[]");
    if (!Array.isArray(saved)) return [];

    const items = new Map<string, WishItem>();
    for (const entry of saved) {
      const { success, data } = wishItemSchema.safeParse(entry);
      if (success && !items.has(data.dealID)) items.set(data.dealID, data);
    }
    return [...items.values()];
  } catch {
    return [];
  }
};

export const saveWishlist = (items: WishItem[]) => {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // The guest wishlist remains usable in memory if storage is unavailable.
  }
};
