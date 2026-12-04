import { useEffect, useState } from "react";

export type WishItem = {
  dealID: string;
  title: string;
  storeID: string;
  thumb: string;
  price: number;
  normalPrice: number;
  savings: number;
  targetPrice?: number | undefined;
  targetDiscount?: number | undefined;
};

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

const KEY = "sowon-wishlist";

export const useWishlist = () => {
  const [items, setItems] = useState<WishItem[]>([]);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      setItems(JSON.parse(localStorage.getItem(KEY) ?? "[]") as WishItem[]);
    } catch {
      setItems([]);
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (ready) localStorage.setItem(KEY, JSON.stringify(items));
  }, [items, ready]);

  return {
    items,
    add: (list: WishItem[]) =>
      setItems((prev) => [
        ...prev,
        ...list.filter((n) => !prev.some((p) => p.dealID === n.dealID)),
      ]),
    remove: (id: string) => setItems((prev) => prev.filter((p) => p.dealID !== id)),
    update: (id: string, patch: Partial<WishItem>) =>
      setItems((prev) => prev.map((p) => (p.dealID === id ? { ...p, ...patch } : p))),
  };
};
