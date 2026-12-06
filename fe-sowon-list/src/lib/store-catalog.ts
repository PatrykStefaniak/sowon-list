import { z } from "zod";

const storeSchema = z.object({ id: z.string().min(1), name: z.string().min(1) });
const cheapSharkPrefix = "cheapshark:";

export const storesSchema = z.object({
  regionalStores: z.array(
    storeSchema.extend({ baseUrl: z.httpUrl().nullable(), searchAvailable: z.boolean() }),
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

export const getCheapSharkStoreId = (
  id: string,
  usOnlyStores: CatalogSnapshot["usOnlyStores"] = [],
) => {
  if (/^\d+$/.test(id)) return id; // Older links already contain the provider ID.
  if (usOnlyStores.some((store) => store.id === id)) return id.slice(cheapSharkPrefix.length);
  return undefined;
};

const cacheKey = "sowon-store-catalog-v2";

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
