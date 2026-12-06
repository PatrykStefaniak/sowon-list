import { skipToken, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { searchDeals } from "@/lib/deals.functions";
import { getCheapSharkStoreId } from "@/lib/store-catalog";
import { useAppSelector } from "@/stores/use-app-store";

export const useDealSearch = (title: string | undefined, stores: string[]) => {
  const search = useServerFn(searchDeals);
  const catalog = useAppSelector((state) => state.storeCatalog.catalog);
  const providerIds = new Set<string>();
  let hasUnknownStore = false;
  for (const id of stores) {
    if (catalog?.regionalStores.some((store) => store.id === id)) continue;

    const providerId = getCheapSharkStoreId(id, catalog?.usOnlyStores);
    if (providerId === undefined) hasUnknownStore = true;
    else providerIds.add(providerId);
  }
  const storeIDs = [...providerIds];
  const canSearch = !hasUnknownStore && (stores.length === 0 || storeIDs.length > 0);

  return useQuery({
    queryKey: ["deals", title, canSearch ? storeIDs : null],
    queryFn:
      title === undefined || !canSearch ? skipToken : () => search({ data: { title, storeIDs } }),
  });
};
