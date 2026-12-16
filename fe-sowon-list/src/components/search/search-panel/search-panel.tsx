import { useState, type SubmitEvent } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/common/button/button";
import { Input } from "@/components/common/input/input";
import {
  getSearchIdentity,
  homeRoute,
  storeSelectionSchema,
} from "@/features/wishlist/home-search";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { useAppDispatch } from "@/stores/use-app-store";
import { dealTitleSchema } from "@/lib/deal-search-fields";
import { useStoreDraft } from "@/hooks/use-store-draft";
import { StoreCatalog } from "@/components/search/store-catalog/store-catalog";
import { SearchFilters } from "@/components/search/search-filters/search-filters";
import "./search-panel.scss";

export const SearchPanel = () => {
  const { q, stores = [] } = homeRoute.useSearch();
  const identity = getSearchIdentity(q, stores);
  const dispatch = useAppDispatch();
  const navigate = homeRoute.useNavigate();
  const [draft, setDraft] = useState({ identity, title: q ?? "" });
  const { picked } = useStoreDraft();

  if (draft.identity !== identity) {
    setDraft({ identity, title: q ?? "" });
  }

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextTitle = dealTitleSchema.safeParse(draft.title);
    const nextStores = storeSelectionSchema.safeParse(picked);
    if (!nextTitle.success || !nextStores.success) return;

    dispatch(searchUiSlice.actions.selectionCleared());
    if (identity === getSearchIdentity(nextTitle.data, nextStores.data)) return;
    void navigate({
      search: ({ maxPrice, minDiscount }) => ({
        q: nextTitle.data,
        stores: nextStores.data.length ? nextStores.data : undefined,
        maxPrice,
        minDiscount,
      }),
      resetScroll: false,
    });
  };

  return (
    <form className="glass panel" onSubmit={onSubmit}>
      <div className="panel__label">// search</div>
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

      <StoreCatalog />
      <SearchFilters />
    </form>
  );
};
