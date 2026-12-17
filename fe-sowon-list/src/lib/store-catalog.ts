import { z } from "zod";

export const regionSchema = z.string().regex(/^[A-Z]{2}$/);
export const currencySchema = z.string().regex(/^[A-Z]{3}$/);
const storeSchema = z.object({ id: z.string().min(1), name: z.string().min(1) });
const cheapSharkPrefix = "cheapshark:";

export const storesSchema = z.object({
  regionalStores: z.array(
    storeSchema.extend({
      baseUrl: z.httpUrl().nullable(),
      searchAvailable: z.boolean(),
      markets: z.record(regionSchema, currencySchema),
    }),
  ),
  usOnlyStores: z.array(
    storeSchema.extend({ id: z.string().regex(/^cheapshark:\d+$/), region: z.literal("US") }),
  ),
});

export const usCatalogStatusSchema = z.enum(["fresh", "stale", "unavailable"]);
const catalogSnapshotSchema = storesSchema.extend({
  usCatalogStatus: usCatalogStatusSchema.nullable(),
});

export type CatalogSnapshot = z.infer<typeof catalogSnapshotSchema>;

export const toCatalogStoreId = (id: string) =>
  /^\d+$/.test(id) ? `${cheapSharkPrefix}${id}` : id;

export const marketCurrencies = (catalog: CatalogSnapshot | null) => {
  const markets = new Map<string, string>([["US", "USD"]]);
  for (const store of catalog?.regionalStores ?? []) {
    if (!store.searchAvailable) continue;
    for (const [region, currency] of Object.entries(store.markets)) markets.set(region, currency);
  }
  return markets;
};

export const compatibleStores = (ids: string[], catalog: CatalogSnapshot, region: string) =>
  ids.filter(
    (id) =>
      catalog.regionalStores.some(
        (store) => store.id === id && store.searchAvailable && store.markets[region] !== undefined,
      ) ||
      (region === "US" && catalog.usOnlyStores.some((store) => store.id === toCatalogStoreId(id))),
  );

const cacheKey = "sowon-store-catalog-v3";

export const loadCachedStores = (): CatalogSnapshot | undefined => {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(cacheKey) ?? "null");
    const result = catalogSnapshotSchema.safeParse(saved);
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
};

export const cacheStores = (stores: CatalogSnapshot) => {
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(stores));
  } catch {
    // The catalog remains usable in Redux when browser storage is unavailable.
  }
};
