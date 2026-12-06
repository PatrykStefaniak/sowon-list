import { useMemo } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/common/button";
import { getSearchIdentity, homeRoute } from "@/features/wishlist/home-search";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { useDealSearch } from "@/features/wishlist/wishlist-queries";
import { wishlistSlice } from "@/stores/wishlist-slice";
import { useAppDispatch, useAppSelector } from "@/stores/use-app-store";
import { passesFilters } from "@/lib/wishlist";
import { toCatalogStoreId } from "@/lib/store-catalog";
import { DealRow } from "./deal-row";

export const ResultsPanel = () => {
  const { q, stores = [], maxPrice, minDiscount } = homeRoute.useSearch();
  const identity = getSearchIdentity(q, stores);
  const dispatch = useAppDispatch();
  const selectedIds = useAppSelector((state) =>
    state.searchUi.identity === identity ? state.searchUi.selectedIds : undefined,
  );
  const items = useAppSelector((state) => state.wishlist.items);
  const wishlistReady = useAppSelector((state) => state.wishlist.ready);
  const inWishlist = useMemo(() => new Set(items.map((item) => item.dealID)), [items]);

  const selected = new Set(selectedIds);
  const results = useDealSearch(q, stores);
  const unsearchedStores = new Set(results.data?.unsearchedStores.map(({ storeId }) => storeId));
  const allStoresUnsearched =
    stores.length > 0 && stores.every((id) => unsearchedStores.has(toCatalogStoreId(id)));
  const deals = allStoresUnsearched ? undefined : results.data?.deals;
  const filtered = (deals ?? []).filter((deal) => passesFilters(deal, maxPrice, minDiscount));
  const eligible = filtered.filter(
    (deal) => selected.has(deal.dealID) && !inWishlist.has(deal.dealID),
  );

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
      {results.isError && <p className="error">&gt; Store search is unavailable right now.</p>}
      {results.isSuccess && !results.isFetching && deals !== undefined && filtered.length === 0 && (
        <p className="muted">&gt; no matches. loosen your filters.</p>
      )}

      <ul className="results">
        {filtered.map((deal) => (
          <DealRow
            key={deal.dealID}
            deal={deal}
            selected={selected.has(deal.dealID)}
            owned={inWishlist.has(deal.dealID)}
            onToggle={(id) => dispatch(searchUiSlice.actions.dealToggled({ identity, id }))}
          />
        ))}
      </ul>
    </div>
  );
};
