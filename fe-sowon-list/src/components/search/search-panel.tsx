import { useState, type SubmitEvent } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/common/button";
import { Input } from "@/components/common/input";
import {
  getSearchIdentity,
  homeRoute,
  storeSelectionSchema,
} from "@/features/wishlist/home-search";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { useAppDispatch, useAppSelector } from "@/stores/use-app-store";
import { dealTitleSchema } from "@/lib/deal-search-fields";
import { StoreCatalog } from "./store-catalog";
import { SearchFilters } from "./search-filters";

export const SearchPanel = ({ onRetryStores }: { onRetryStores: () => Promise<void> }) => {
  const { q, stores = [] } = homeRoute.useSearch();
  const catalog = useAppSelector((state) => state.storeCatalog.stores);
  const identity = getSearchIdentity(q, stores);
  const dispatch = useAppDispatch();
  const navigate = homeRoute.useNavigate();
  const [draft, setDraft] = useState({ identity, title: q ?? "", picked: stores });

  if (draft.identity !== identity) {
    setDraft({ identity, title: q ?? "", picked: stores });
  }

  const resolveSelection = (ids: string[]) =>
    ids.map((id) => catalog.find((store) => store.cheapSharkId === id)?.id ?? id);
  const picked = resolveSelection(draft.picked);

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

  const toggleStore = (id: string) => {
    setDraft((current) => {
      const selection = resolveSelection(current.picked);
      return {
        ...current,
        picked: selection.includes(id)
          ? selection.filter((pickedId) => pickedId !== id)
          : [...selection, id],
      };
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

      <StoreCatalog
        picked={picked}
        onToggle={toggleStore}
        onClear={() => setDraft((current) => ({ ...current, picked: [] }))}
        onRetry={onRetryStores}
      />
      <SearchFilters />
    </form>
  );
};
