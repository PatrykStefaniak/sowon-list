import { storesSchema, usCatalogStatusSchema } from "@/lib/store-catalog";

export const getStores = async () => {
  const response = await fetch("/api/stores", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Store catalog request failed (HTTP ${response.status})`);

  const stores = storesSchema.parse(await response.json());
  const status = usCatalogStatusSchema.safeParse(response.headers.get("CheapShark-Catalog-Status"));
  return { ...stores, usCatalogStatus: status.success ? status.data : null };
};
