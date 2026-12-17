import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/common/button/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/common/tooltip/tooltip";
import { getSearchIdentity, homeRoute } from "@/features/wishlist/home-search";
import type { WishlistState } from "@/features/wishlist/use-wishlist";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { useDealSearch } from "@/features/wishlist/wishlist-queries";
import { useAppDispatch, useAppSelector } from "@/stores/use-app-store";
import {
  dealSelectionId,
  toWishlistOffer,
  passesFilters,
  wishlistListingId,
  wishlistRetryAt,
  wishlistWriteMessage,
} from "@/lib/wishlist";
import type { Deal } from "@/lib/deals-api";
import { MAX_WISHLIST_BATCH_SIZE, WishlistRequestError } from "@/lib/wishlist-api";
import { toCatalogStoreId } from "@/lib/store-catalog";
import { DealRow } from "@/components/results/deal-row/deal-row";
import "./results-panel.scss";

type AddFailure = {
  accountId: string;
  selectionVersion: number;
  message: string;
  retryAt: number;
  conflict: boolean;
};

const addErrorMessage = (error: unknown, offers: Deal[], retryAt: number, now: number) => {
  if (error instanceof WishlistRequestError) {
    const offer = error.itemIndex === undefined ? undefined : offers[error.itemIndex];
    const listing = offer ? `“${offer.title}”` : "a selected offer";
    if (error.status === 400 || error.status === 404) {
      return `Could not save ${listing}. Deselect it or search again for a current offer.`;
    }
    if (error.status === 409) {
      return `Could not save ${listing} because its target or currency conflicts with a saved listing. Reload your wishlist to check it.`;
    }
    if (error.status === 503 && retryAt > now) {
      return "The store is rate-limiting requests. Adding will be available again after the cooldown.";
    }
  }
  return wishlistWriteMessage(error, "Could not add the selected offers. Try again.");
};

type ResultsPanelProps = { accountId: string | undefined; wishlist: WishlistState };

export const ResultsPanel = ({ accountId, wishlist }: ResultsPanelProps) => {
  const { q, stores = [], region = "US", maxPrice, minDiscount } = homeRoute.useSearch();
  const identity = getSearchIdentity(q, stores, region);
  const dispatch = useAppDispatch();
  const searchUi = useAppSelector((state) => state.searchUi);
  const { selectionVersion } = searchUi;
  const [failure, setFailure] = useState<AddFailure>();
  const retryAt = failure?.accountId === accountId ? (failure?.retryAt ?? 0) : 0;

  useEffect(() => {
    if (!retryAt) return;
    const timer = setTimeout(
      () => {
        setFailure((current) => (current?.retryAt === retryAt ? undefined : current));
      },
      Math.max(0, retryAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [retryAt]);

  const inWishlist = new Set(wishlist.items?.map(wishlistListingId));
  const selected = new Set(searchUi.identity === identity ? searchUi.selectedIds : []);
  const results = useDealSearch(q, stores, region);
  const catalog = useAppSelector((state) => state.storeCatalog.catalog);
  const names = new Map(
    [...(catalog?.regionalStores ?? []), ...(catalog?.usOnlyStores ?? [])].map(({ id, name }) => [
      id,
      name,
    ]),
  );
  const skipped = results.data?.unsearchedStores ?? [];
  const unsearchedStores = new Set(skipped.map(({ storeId }) => storeId));
  const allStoresUnsearched =
    stores.length > 0
      ? stores.every((id) => unsearchedStores.has(toCatalogStoreId(id)))
      : region !== "US" &&
        skipped.length > 0 &&
        !results.data?.deals.length &&
        !catalog?.regionalStores.some(
          (store) =>
            store.searchAvailable && store.markets[region] && !unsearchedStores.has(store.id),
        );
  const notices = skipped.filter(
    ({ reason }) =>
      stores.length > 0 ||
      !["search_not_implemented", "search_disabled", "unsupported_region"].includes(reason),
  );
  const deals = allStoresUnsearched ? undefined : results.data?.deals;
  const filtered = (deals ?? []).filter((deal) => passesFilters(deal, maxPrice, minDiscount));
  const eligible = filtered.filter(
    (deal) => selected.has(dealSelectionId(deal)) && !inWishlist.has(wishlistListingId(deal)),
  );
  const uniqueOffers = new Map<string, Deal>();

  for (const offer of eligible) {
    const listing = wishlistListingId(offer);
    if (!uniqueOffers.has(listing)) uniqueOffers.set(listing, offer);
  }

  const exceedsLimit = uniqueOffers.size > MAX_WISHLIST_BATCH_SIZE;
  const canAdd = wishlist.canWrite && uniqueOffers.size > 0 && !exceedsLimit && !retryAt;
  const visibleFailure =
    failure &&
    failure.accountId === accountId &&
    (retryAt || failure.selectionVersion === selectionVersion)
      ? failure
      : undefined;

  const addSelected = async () => {
    if (!accountId || !canAdd) return;
    const offers = [...uniqueOffers.values()];
    setFailure(undefined);

    try {
      await wishlist.add(offers.map(toWishlistOffer), (saved) => {
        const confirmed = new Set(saved.map(wishlistListingId));
        const ids = eligible
          .filter((deal) => confirmed.has(wishlistListingId(deal)))
          .map(dealSelectionId);
        dispatch(searchUiSlice.actions.savedDealsDeselected({ selectionVersion, ids }));
      });
    } catch (error) {
      const now = Date.now();
      const until =
        error instanceof WishlistRequestError && error.status === 503
          ? wishlistRetryAt(error.retryAfter, now)
          : now;
      setFailure({
        accountId,
        selectionVersion,
        retryAt: until > now ? until : 0,
        message: addErrorMessage(error, offers, until, now),
        conflict: error instanceof WishlistRequestError && error.status === 409,
      });
    }
  };

  const addButton = (
    <Button
      type="button"
      className="btn-neon"
      disabled={!accountId || !canAdd}
      onClick={() => void addSelected()}
    >
      <Plus /> Add {(accountId && uniqueOffers.size) || ""} to wishlist
    </Button>
  );

  return (
    <div className="glass panel">
      <div className="results__head">
        <div className="panel__label">
          // results {deals !== undefined ? `[${filtered.length}/${deals.length}]` : ""}
        </div>
        {accountId ? (
          addButton
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span
                className="inline-flex cursor-not-allowed rounded-md focus-visible:ring-1 focus-visible:ring-ring"
                tabIndex={0}
              >
                {addButton}
              </span>
            </TooltipTrigger>
            <TooltipContent>Sign in to add items to your wishlist.</TooltipContent>
          </Tooltip>
        )}
      </div>

      {accountId && exceedsLimit && (
        <p role="status" className="muted">
          Select up to {MAX_WISHLIST_BATCH_SIZE} listings per add.
        </p>
      )}
      {visibleFailure && (
        <div>
          <p role="alert" className="error">
            {visibleFailure.message}
          </p>
          {visibleFailure.conflict && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={wishlist.busy}
              onClick={() => {
                setFailure(undefined);
                wishlist.reload();
              }}
            >
              Reload wishlist
            </Button>
          )}
        </div>
      )}

      {q === undefined && <p className="muted">&gt; awaiting input_</p>}
      {results.isFetching && <p className="muted blink">&gt; scanning stores...</p>}
      {results.isError && <p className="error">&gt; Store search is unavailable right now.</p>}
      {results.isSuccess && !results.isFetching && (notices.length > 0 || allStoresUnsearched) && (
        <p role="status" className="muted">
          {notices.length
            ? `Could not search: ${notices.map(({ storeId }) => names.get(storeId) ?? storeId).join(", ")}.`
            : "No stores are available for this market."}
        </p>
      )}
      {results.isSuccess &&
        !results.isFetching &&
        deals !== undefined &&
        filtered.length === 0 &&
        notices.length === 0 && <p className="muted">&gt; no matches. loosen your filters.</p>}

      <ul className="results">
        {filtered.map((deal) => (
          <DealRow
            key={dealSelectionId(deal)}
            storeName={names.get(deal.storeId) ?? deal.storeId}
            deal={deal}
            selected={selected.has(dealSelectionId(deal))}
            owned={inWishlist.has(wishlistListingId(deal))}
            onToggle={() =>
              dispatch(searchUiSlice.actions.dealToggled({ identity, id: dealSelectionId(deal) }))
            }
          />
        ))}
      </ul>
    </div>
  );
};
