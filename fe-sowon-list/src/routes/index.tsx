import { AppHeader } from "@/components/layout/app-header";
import { SearchPanel } from "@/components/search/search-panel";
import { ResultsPanel } from "@/components/results/results-panel";
import { WishlistPanel } from "@/components/wishlist/wishlist-panel";
import { parseOptionalNumber } from "@/lib/utils";
import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, type SubmitEvent } from "react";
import { getStores, searchDeals, type Deal } from "@/lib/deals.functions";
import { passesFilters, useWishlist } from "@/lib/wishlist";

const storesQuery = queryOptions({
  queryKey: ["stores"],
  queryFn: () => getStores(),
  staleTime: 3_600_000,
});

const Index = () => {
  const { data: stores } = useSuspenseQuery(storesQuery);
  const storeById = useMemo(() => new Map(stores.map((s) => [s.id, s])), [stores]);
  const search = useServerFn(searchDeals);
  const wishlist = useWishlist();

  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string[]>(["1", "7", "25"]);
  const [maxPrice, setMaxPrice] = useState("");
  const [minDiscount, setMinDiscount] = useState(0);
  const [submitted, setSubmitted] = useState<{ title: string; storeIDs: string[] } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const results = useQuery({
    queryKey: ["deals", submitted],
    queryFn: () => search({ data: submitted! }),
    enabled: submitted !== null,
  });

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
      list.map((d: Deal) => ({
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

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sowon List — game wishlist & deal tracker" },
      {
        name: "description",
        content:
          "Search game stores at once, wishlist titles and set your target price or discount.",
      },
      { property: "og:title", content: "Sowon List — game wishlist & deal tracker" },
      {
        property: "og:description",
        content:
          "Search game stores at once, wishlist titles and set your target price or discount.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.query({ ...storesQuery, staleTime: "static" }),
  component: Index,
});
