import { skipToken, useQuery } from "@tanstack/react-query";
import { searchDeals } from "@/lib/deals-api";
import { toCatalogStoreId } from "@/lib/store-catalog";

export const useDealSearch = (title: string | undefined, stores: string[], region: string) => {
  const storeIds = [...new Set(stores.map(toCatalogStoreId))].sort();

  return useQuery({
    queryKey: ["deals", title, storeIds, region],
    queryFn:
      title === undefined
        ? skipToken
        : ({ signal }) => searchDeals(title, storeIds, region, signal),
    retry: false,
  });
};
