import { createServerFn } from "@tanstack/react-start";
import { storesSchema, usCatalogStatusSchema } from "@/lib/store-catalog";

export const getStores = createServerFn({ method: "GET" }).handler(async () => {
  const origin =
    process.env["SOWON_BACKEND_ORIGIN"] ||
    (import.meta.env.DEV ? "http://localhost:8080" : undefined);
  if (!origin) throw new Error("SOWON_BACKEND_ORIGIN is not configured");

  const response = await fetch(new URL("/api/stores", origin), {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Store catalog request failed (HTTP ${response.status})`);

  const stores = storesSchema.parse(await response.json());
  const status = usCatalogStatusSchema.safeParse(response.headers.get("CheapShark-Catalog-Status"));
  return { ...stores, usCatalogStatus: status.success ? status.data : null };
});
