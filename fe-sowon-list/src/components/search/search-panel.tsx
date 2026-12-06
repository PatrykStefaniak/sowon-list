import { useState, type SubmitEvent } from "react";
import { Search } from "lucide-react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/common/button";
import { Input } from "@/components/common/input";
import { getSearchIdentity, getSearchStoreIds, homeRoute } from "@/features/wishlist/home-search";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { storesQuery } from "@/features/wishlist/wishlist-queries";
import { useAppDispatch } from "@/stores/use-app-store";
import { dealStoreIdsSchema, dealTitleSchema } from "@/lib/deal-search-fields";
import { StoreSelector } from "./store-selector";
import { SearchFilters } from "./search-filters";

export const SearchPanel = () => {
  const { q, stores: submittedStores } = homeRoute.useSearch();
  const storeIds = getSearchStoreIds(submittedStores);
  const identity = getSearchIdentity(q, storeIds);
  const { data: stores } = useSuspenseQuery(storesQuery);
  const dispatch = useAppDispatch();
  const navigate = homeRoute.useNavigate();
  const [draft, setDraft] = useState({ identity, title: q ?? "", picked: storeIds });
  if (draft.identity !== identity) {
    setDraft({ identity, title: q ?? "", picked: storeIds });
  }

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextTitle = dealTitleSchema.safeParse(draft.title);
    const nextStores = dealStoreIdsSchema.safeParse(draft.picked);
    if (!nextTitle.success || !nextStores.success) return;

    dispatch(searchUiSlice.actions.selectionCleared());
    if (identity === getSearchIdentity(nextTitle.data, nextStores.data)) {
      return;
    }
    void navigate({
      search: (previous) => ({ ...previous, q: nextTitle.data, stores: nextStores.data }),
      resetScroll: false,
    });
  };

  const toggleStore = (id: string) => {
    setDraft((current) => ({
      ...current,
      picked: current.picked.includes(id)
        ? current.picked.filter((value) => value !== id)
        : [...current.picked, id],
    }));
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

      <StoreSelector stores={stores} picked={draft.picked} toggleStore={toggleStore} />
      <SearchFilters />
    </form>
  );
};
