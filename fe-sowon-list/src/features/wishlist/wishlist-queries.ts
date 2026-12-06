import { skipToken, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { searchDeals } from "@/lib/deals.functions";
import { useAppSelector } from "@/stores/use-app-store";

export const useDealSearch = (title: string | undefined, stores: string[]) => {
  const search = useServerFn(searchDeals);
  const { stores: catalog, status } = useAppSelector((state) => state.storeCatalog);
  const storeIDs = stores.map((id) =>
    /^\d+$/.test(id) ? id : catalog.find((store) => store.id === id)?.cheapSharkId,
  );
  const canSearch = storeIDs.every((id) => id != null);

  const results = useQuery({
    queryKey: ["deals", title, storeIDs],
    queryFn:
      title === undefined || !canSearch ? skipToken : () => search({ data: { title, storeIDs } }),
  });

  let filterError: string | undefined;
  if (title !== undefined && !canSearch) {
    if (status === "succeeded") {
      filterError = "Deal search doesn't support all selected stores yet.";
    } else if (status === "failed") {
      filterError = "Retry loading stores or clear the store filters to search.";
    }
  }

  return { results, filterError };
};
