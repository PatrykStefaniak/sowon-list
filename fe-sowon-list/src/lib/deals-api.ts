import { z } from "zod";
import { currencySchema, regionSchema } from "@/lib/store-catalog";

const offerSchema = z.object({
  productId: z.string().min(1),
  url: z.httpUrl(),
  title: z.string(),
  salePrice: z.number(),
  normalPrice: z.number(),
  savings: z.number(),
  thumb: z.string().nullable(),
  rating: z.string().nullable(),
  region: regionSchema,
  currency: currencySchema,
});

const dealSchema = z.union([
  offerSchema.extend({
    storeId: z.string().regex(/^cheapshark:\d+$/),
    dealID: z.string().min(1),
    gameID: z.string(),
    storeID: z.string(),
    region: z.literal("US"),
    currency: z.literal("USD"),
  }),
  offerSchema.extend({ storeId: z.string().regex(/^[a-z][a-z0-9-]*$/) }),
]);

const searchResponseSchema = z.object({
  deals: z.array(dealSchema),
  unsearchedStores: z.array(z.object({ storeId: z.string(), reason: z.string() })),
});

export type Deal = z.infer<typeof dealSchema>;

export const searchDeals = async (
  title: string,
  storeIds: string[],
  region: string,
  signal: AbortSignal,
) => {
  const params = new URLSearchParams({ title, region });
  for (const id of storeIds) params.append("storeIds", id);

  const response = await fetch(`/api/deals/search?${params}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) throw new Error(`Deal search failed (HTTP ${response.status})`);
  const result = searchResponseSchema.parse(await response.json());
  if (result.deals.some((deal) => deal.region !== region)) {
    throw new Error("Store returned a different market.");
  }
  return result;
};
