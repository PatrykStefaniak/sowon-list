import { useEffect, useMemo } from "react";
import { Plus } from "lucide-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/common/button";
import { getSearchIdentity, getSearchStoreIds, homeRoute } from "@/features/wishlist/home-search";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { storesQuery, useDealSearch } from "@/features/wishlist/wishlist-queries";
import { wishlistSlice } from "@/stores/wishlist-slice";
import { useAppDispatch, useAppSelector } from "@/stores/use-app-store";
import { passesFilters } from "@/lib/wishlist";
import { DealRow } from "./deal-row";

export const ResultsPanel = () => {
  const { q, stores, maxPrice, minDiscount } = homeRoute.useSearch();
  const storeIds = getSearchStoreIds(stores);
  const identity = getSearchIdentity(q, storeIds);
  const dispatch = useAppDispatch();
  const selection = useAppSelector((state) => state.searchUi);
  const items = useAppSelector((state) => state.wishlist.items);
  const wishlistReady = useAppSelector((state) => state.wishlist.ready);
  const { data: catalog } = useSuspenseQuery(storesQuery);
  const storeById = useMemo(() => new Map(catalog.map((store) => [store.id, store])), [catalog]);
  const inWishlist = useMemo(() => new Set(items.map((item) => item.dealID)), [items]);

  useEffect(() => {
    dispatch(searchUiSlice.actions.searchChanged(identity));
  }, [dispatch, identity]);

  const selected = new Set(selection.identity === identity ? selection.selectedIds : []);
  const results = useDealSearch(q === undefined ? null : { title: q, storeIDs: storeIds });
  const deals = results.data?.deals;
  const filtered = (deals ?? []).filter((deal) => passesFilters(deal, maxPrice, minDiscount));
  const eligible = filtered.filter(
    (deal) => selected.has(deal.dealID) && !inWishlist.has(deal.dealID),
  );
  const error =
    results.data?.error ?? (results.isError ? "Store search is unavailable right now." : undefined);

  const addSelected = () => {
    dispatch(
      wishlistSlice.actions.itemsAdded(
        eligible.map(({ dealID, title, storeID, thumb, salePrice, normalPrice, savings }) => ({
          dealID,
          title,
          storeID,
          thumb,
          price: salePrice,
          normalPrice,
          savings,
        })),
      ),
    );
    dispatch(searchUiSlice.actions.selectionCleared());
  };

  return (
    <div className="glass panel">
      <div className="results__head">
        <div className="panel__label">
          // results {deals !== undefined ? `[${filtered.length}/${deals.length}]` : ""}
        </div>
        <Button
          className="btn-neon"
          disabled={!wishlistReady || eligible.length === 0}
          onClick={addSelected}
        >
          <Plus /> Add {eligible.length || ""} to wishlist
        </Button>
      </div>

      {q === undefined && <p className="muted">&gt; awaiting input_</p>}
      {results.isFetching && <p className="muted blink">&gt; scanning stores...</p>}
      {error && <p className="error">&gt; {error}</p>}
      {results.isSuccess && !results.isFetching && filtered.length === 0 && !error && (
        <p className="muted">&gt; no matches. loosen your filters.</p>
      )}

      <ul className="results">
        {filtered.map((deal) => (
          <DealRow
            key={deal.dealID}
            deal={deal}
            store={storeById.get(deal.storeID)}
            selected={selected.has(deal.dealID)}
            owned={inWishlist.has(deal.dealID)}
            onToggle={(id) => dispatch(searchUiSlice.actions.dealToggled({ identity, id }))}
          />
        ))}
      </ul>
    </div>
  );
};
