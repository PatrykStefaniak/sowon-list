import { useState, type SubmitEvent } from "react";
import { ChevronDown, Globe, Search } from "lucide-react";
import { Button } from "@/components/common/button/button";
import { Input } from "@/components/common/input/input";
import {
  getSearchIdentity,
  homeRoute,
  storeSelectionSchema,
} from "@/features/wishlist/home-search";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { useAppDispatch, useAppSelector } from "@/stores/use-app-store";
import { compatibleStores, marketCurrencies } from "@/lib/store-catalog";
import { dealTitleSchema } from "@/lib/deal-search-fields";
import { useStoreDraft } from "@/hooks/use-store-draft";
import { StoreCatalog } from "@/components/search/store-catalog/store-catalog";
import { SearchFilters } from "@/components/search/search-filters/search-filters";
import "./search-panel.scss";

const countries = new Intl.DisplayNames(["en"], { type: "region" });

export const SearchPanel = () => {
  const { q, stores = [], region = "US" } = homeRoute.useSearch();
  const identity = getSearchIdentity(q, stores, region);
  const catalog = useAppSelector((state) => state.storeCatalog.catalog);
  const markets = marketCurrencies(catalog);
  const options = Array.from(markets, ([code, currency]) => ({
    code,
    label: `${countries.of(code) ?? code} · ${currency}`,
  })).sort((a, b) => a.label.localeCompare(b.label));
  const dispatch = useAppDispatch();
  const navigate = homeRoute.useNavigate();
  const [draft, setDraft] = useState({ submitted: q, title: q ?? "" });
  const { picked } = useStoreDraft();

  if (draft.submitted !== q) {
    setDraft({ submitted: q, title: q ?? "" });
  }

  const changeMarket = (nextRegion: string) => {
    if (!catalog || region === nextRegion || !markets.has(nextRegion)) return;
    // Rerun the submitted query, not an unfinished title or store selection.
    const nextStores = compatibleStores(stores, catalog, nextRegion);
    dispatch(
      searchUiSlice.actions.marketChanged({
        identity: getSearchIdentity(q, nextStores, nextRegion),
        picked: compatibleStores(picked, catalog, nextRegion),
      }),
    );
    void navigate({
      search: ({ minDiscount }) => ({
        q,
        region: nextRegion,
        stores: nextStores.length ? nextStores : undefined,
        minDiscount,
      }),
      resetScroll: false,
    });
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextTitle = dealTitleSchema.safeParse(draft.title);
    const nextStores = storeSelectionSchema.safeParse(picked);
    if (!nextTitle.success || !nextStores.success) return;

    dispatch(searchUiSlice.actions.selectionCleared());
    if (identity === getSearchIdentity(nextTitle.data, nextStores.data, region)) return;
    void navigate({
      search: ({ maxPrice, minDiscount }) => ({
        q: nextTitle.data,
        region,
        stores: nextStores.data.length ? nextStores.data : undefined,
        maxPrice,
        minDiscount,
      }),
      resetScroll: false,
    });
  };

  return (
    <form className="glass panel" onSubmit={onSubmit}>
      <div className="search-head">
        <div className="panel__label">// search</div>
        <label className="market-select">
          <Globe size={15} aria-hidden />
          <select
            aria-label="Country"
            value={region}
            disabled={!catalog || (markets.size === 1 && markets.has(region))}
            onChange={(event) => changeMarket(event.currentTarget.value)}
          >
            {!markets.has(region) && (
              <option value={region} disabled>
                {countries.of(region) ?? region}
              </option>
            )}
            {options.map(({ code, label }) => (
              <option key={code} value={code}>
                {label}
              </option>
            ))}
          </select>
          <ChevronDown size={14} aria-hidden />
        </label>
      </div>
      <div className="search-row">
        <span className="search-row__prompt">$</span>
        <Input
          className="search-row__input"
          placeholder="game title..."
          aria-label="Game title"
          value={draft.title}
          maxLength={100}
          onChange={({ currentTarget: { value } }) => {
            setDraft((current) => ({ ...current, title: value }));
          }}
        />
        <Button type="submit" className="btn-neon" disabled={!draft.title.trim()}>
          <Search /> Run search
        </Button>
      </div>

      <StoreCatalog region={region} />
      <SearchFilters currency={markets.get(region)} />
    </form>
  );
};
