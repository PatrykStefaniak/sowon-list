import { queryOptions, skipToken, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getStores, searchDeals } from "@/lib/deals.functions";

export type DealSearchInput = { title: string; storeIDs: string[] };

export const storesQuery = queryOptions({
  queryKey: ["stores"],
  queryFn: () => getStores(),
  staleTime: 3_600_000,
});

export const useDealSearch = (input: DealSearchInput | null) => {
  const search = useServerFn(searchDeals);

  return useQuery({
    queryKey: ["deals", input && { ...input, storeIDs: [...input.storeIDs].sort() }],
    queryFn: input === null ? skipToken : () => search({ data: input }),
  });
};
