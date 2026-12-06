import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { dealStoreIdsSchema, dealTitleSchema } from "@/lib/deal-search-fields";

const API = "https://www.cheapshark.com/api/1.0";
const UA = "SowonList/1.0 (wishlist app)";

export type Store = { id: string; name: string; icon: string };
export type Deal = {
  dealID: string;
  gameID: string;
  title: string;
  storeID: string;
  salePrice: number;
  normalPrice: number;
  savings: number;
  thumb: string;
  rating: string | null;
};

export const getStores = createServerFn({ method: "GET" }).handler(async (): Promise<Store[]> => {
  const res = await fetch(`${API}/stores`, { headers: { "User-Agent": UA } });
  if (!res.ok) return [];
  const raw = (await res.json()) as Array<{
    storeID: string;
    storeName: string;
    isActive: number;
    images: { icon: string };
  }>;
  return raw
    .filter((s) => s.isActive === 1)
    .map((s) => ({
      id: s.storeID,
      name: s.storeName,
      icon: `https://www.cheapshark.com${s.images.icon}`,
    }));
});

export const searchDeals = createServerFn({ method: "GET" })
  .validator((d) =>
    z
      .object({
        title: dealTitleSchema,
        storeIDs: dealStoreIdsSchema,
        maxPrice: z.number().min(0).max(1000).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }): Promise<{ deals: Deal[]; error?: string }> => {
    const p = new URLSearchParams({ title: data.title, pageSize: "60", sortBy: "Price" });
    if (data.storeIDs.length) p.set("storeID", data.storeIDs.join(","));
    if (data.maxPrice !== undefined) p.set("upperPrice", String(data.maxPrice));
    const res = await fetch(`${API}/deals?${p}`, { headers: { "User-Agent": UA } });
    if (!res.ok) {
      console.error("cheapshark", res.status);
      return { deals: [], error: "Store search is unavailable right now." };
    }
    const raw = (await res.json()) as Array<Record<string, string | null>>;
    return {
      deals: raw.map((r) => ({
        dealID: r["dealID"] ?? "",
        gameID: r["gameID"] ?? "",
        title: r["title"] ?? "",
        storeID: r["storeID"] ?? "",
        salePrice: Number(r["salePrice"] ?? 0),
        normalPrice: Number(r["normalPrice"] ?? 0),
        savings: Math.round(Number(r["savings"] ?? 0)),
        thumb: r["thumb"] ?? "",
        rating: r["steamRatingText"] ?? null,
      })),
    };
  });
