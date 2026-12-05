import { AppHeader } from "@/components/layout/app-header";
import { SearchPanel } from "@/components/search/search-panel";
import { ResultsPanel } from "@/components/results/results-panel";
import { WishlistPanel } from "@/components/wishlist/wishlist-panel";
import { parseOptionalNumber } from "@/lib/utils";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useMemo, useState, type SubmitEvent } from "react";
import { passesFilters, useWishlist } from "@/lib/wishlist";
import { storesQuery, useDealSearch, type DealSearchInput } from "./wishlist-queries";

export const WishlistPage = () => {
  const { data: stores } = useSuspenseQuery(storesQuery);
  const storeById = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores]);
  const wishlist = useWishlist();

  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string[]>(["1", "7", "25"]);
  const [maxPrice, setMaxPrice] = useState("");
  const [minDiscount, setMinDiscount] = useState(0);
  const [submitted, setSubmitted] = useState<DealSearchInput | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const results = useDealSearch(submitted);

  const filtered = (results.data?.deals ?? []).filter((d) =>
    passesFilters(d, parseOptionalNumber(maxPrice), minDiscount || undefined),
  );

  const onSubmit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSelected(new Set());
    setSubmitted({ title: title.trim(), storeIDs: picked });
  };

  const toggleStore = (id: string) =>
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const toggleDeal = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const addSelected = () => {
    const list = filtered.filter((d) => selected.has(d.dealID));
    wishlist.add(
      list.map((d) => ({
        dealID: d.dealID,
        title: d.title,
        storeID: d.storeID,
        thumb: d.thumb,
        price: d.salePrice,
        normalPrice: d.normalPrice,
        savings: d.savings,
      })),
    );
    setSelected(new Set());
  };

  const inList = new Set(wishlist.items.map((i) => i.dealID));

  return (
    <div className="sowon">
      <div className="sowon__grid-bg" aria-hidden />
      <AppHeader />

      <main className="sowon__layout">
        <section className="sowon__main">
          <SearchPanel
            title={title}
            setTitle={setTitle}
            stores={stores}
            picked={picked}
            toggleStore={toggleStore}
            onSubmit={onSubmit}
            maxPrice={maxPrice}
            minDiscount={minDiscount}
            setMaxPrice={setMaxPrice}
            setMinDiscount={setMinDiscount}
          />

          <ResultsPanel
            filtered={filtered}
            totalCount={results.data?.deals.length}
            error={results.data?.error}
            submitted={submitted !== null}
            isFetching={results.isFetching}
            isSuccess={results.isSuccess}
            selected={selected}
            inList={inList}
            storeById={storeById}
            addSelected={addSelected}
            toggleDeal={toggleDeal}
          />
        </section>

        <WishlistPanel
          items={wishlist.items}
          storeById={storeById}
          onRemove={wishlist.remove}
          onUpdate={wishlist.update}
        />
      </main>
    </div>
  );
};
