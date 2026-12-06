import { z } from "zod";

export const storesSchema = z.array(
  z.object({
    id: z.string().min(1),
    name: z.string().min(1),
    baseUrl: z.httpUrl().nullable(),
    cheapSharkId: z.string().regex(/^\d+$/).nullish(),
  }),
);

export type CatalogStore = z.infer<typeof storesSchema>[number];

const cacheKey = "sowon-store-catalog";

export const loadCachedStores = (): CatalogStore[] | undefined => {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(cacheKey) ?? "null");
    const result = storesSchema.safeParse(saved);
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
};

export const cacheStores = (stores: CatalogStore[]) => {
  try {
    window.localStorage.setItem(cacheKey, JSON.stringify(stores));
  } catch {
    // The catalog remains usable in Redux when browser storage is unavailable.
  }
};
