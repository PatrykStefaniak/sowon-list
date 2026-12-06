import { z } from "zod";

const dealSchema = z.object({
  dealID: z.string(),
  gameID: z.string(),
  title: z.string(),
  storeID: z.string(),
  storeId: z.string(),
  salePrice: z.number(),
  normalPrice: z.number(),
  savings: z.number(),
  thumb: z.string(),
  rating: z.string().nullable(),
  region: z.literal("US"),
  currency: z.literal("USD"),
});

const searchResponseSchema = z.object({
  deals: z.array(dealSchema),
  unsearchedStores: z.array(z.object({ storeId: z.string(), reason: z.string() })),
});

export type Deal = z.infer<typeof dealSchema>;

export const searchDeals = async (title: string, storeIds: string[], signal: AbortSignal) => {
  const params = new URLSearchParams({ title, region: "US" });
  for (const id of storeIds) params.append("storeIds", id);

  const response = await fetch(`/api/deals/search?${params}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw new Error(`Deal search failed (HTTP ${response.status})`);
  return searchResponseSchema.parse(await response.json());
};
