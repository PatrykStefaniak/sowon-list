import { createFileRoute } from "@tanstack/react-router";
import { queryOptions, useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState, type FormEvent } from "react";
import { Search, Plus, Trash2, Target, ExternalLink, Terminal } from "lucide-react";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Checkbox } from "@/components/checkbox";
import { Slider } from "@/components/slider";
import { getStores, searchDeals, type Deal } from "@/lib/deals.functions";
import { meetsTarget, passesFilters, useWishlist } from "@/lib/wishlist";

const storesQuery = queryOptions({ queryKey: ["stores"], queryFn: () => getStores(), staleTime: 3_600_000 });

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Sowon List — game wishlist & deal tracker" },
      { name: "description", content: "Search game stores at once, wishlist titles and set your target price or discount." },
      { property: "og:title", content: "Sowon List — game wishlist & deal tracker" },
      { property: "og:description", content: "Search game stores at once, wishlist titles and set your target price or discount." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(storesQuery),
  component: Index,
});

const num = (v: string) => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

function Index() {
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
    passesFilters(d, num(maxPrice), minDiscount || undefined),
  );

  const onSubmit = (e: FormEvent) => {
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
      <header className="sowon__header">
        <div className="sowon__brand">
          <Terminal className="sowon__brand-icon" />
          <h1>
            sowon<span>_list</span>
          </h1>
          <span className="sowon__cursor" aria-hidden />
        </div>
        <p className="sowon__tagline">&gt; scan the stores. lock your targets. wait for the drop.</p>
      </header>

      <main className="sowon__layout">
        <section className="sowon__main">
          <form className="glass panel" onSubmit={onSubmit}>
            <div className="panel__label">// search</div>
            <div className="search-row">
              <span className="search-row__prompt">$</span>
              <Input
                className="search-row__input"
                placeholder="game title..."
                aria-label="Game title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Button type="submit" className="btn-neon" disabled={!title.trim()}>
                <Search /> Run search
              </Button>
            </div>

            <div className="panel__label">// stores ({picked.length || "all"})</div>
            <div className="stores">
              {stores.map((s) => (
                <button
                  type="button"
                  key={s.id}
                  className={`chip ${picked.includes(s.id) ? "chip--on" : ""}`}
                  onClick={() => toggleStore(s.id)}
                  aria-pressed={picked.includes(s.id)}
                >
                  <img src={s.icon} alt="" width={14} height={14} loading="lazy" />
                  {s.name}
                </button>
              ))}
            </div>

            <div className="filters">
              <label className="filters__item">
                <span className="panel__label">// max price ($)</span>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  placeholder="any"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                />
              </label>
              <div className="filters__item">
                <span className="panel__label">// min discount: {minDiscount}%</span>
                <Slider
                  className="neon-slider"
                  value={[minDiscount]}
                  max={95}
                  step={5}
                  aria-label="Minimum discount"
                  onValueChange={(v) => setMinDiscount(v[0] ?? 0)}
                />
              </div>
            </div>
          </form>

          <div className="glass panel">
            <div className="results__head">
              <div className="panel__label">
                // results {results.data ? `[${filtered.length}/${results.data.deals.length}]` : ""}
              </div>
              <Button className="btn-neon" disabled={selected.size === 0} onClick={addSelected}>
                <Plus /> Add {selected.size || ""} to wishlist
              </Button>
            </div>

            {!submitted && <p className="muted">&gt; awaiting input_</p>}
            {results.isFetching && <p className="muted blink">&gt; scanning stores...</p>}
            {results.data?.error && <p className="error">&gt; {results.data.error}</p>}
            {results.isSuccess && !results.isFetching && filtered.length === 0 && !results.data.error && (
              <p className="muted">&gt; no matches. loosen your filters.</p>
            )}

            <ul className="results">
              {filtered.map((d) => {
                const store = storeById.get(d.storeID);
                const owned = inList.has(d.dealID);
                return (
                  <li key={d.dealID} className={`deal ${selected.has(d.dealID) ? "deal--selected" : ""}`}>
                    <Checkbox
                      className="neon-check"
                      checked={selected.has(d.dealID) || owned}
                      disabled={owned}
                      onCheckedChange={() => toggleDeal(d.dealID)}
                      aria-label={`Select ${d.title}`}
                    />
                    <img className="deal__thumb" src={d.thumb} alt="" loading="lazy" />
                    <div className="deal__info">
                      <div className="deal__title">{d.title}</div>
                      <div className="deal__meta">
                        {store && <img src={store.icon} alt="" width={12} height={12} />}
                        {store?.name ?? "Store"}
                        {d.rating && <span>· {d.rating}</span>}
                        {owned && <span className="tag">in wishlist</span>}
                      </div>
                    </div>
                    <div className="deal__price">
                      {d.savings > 0 && <span className="discount">-{d.savings}%</span>}
                      {d.savings > 0 && <s>${d.normalPrice.toFixed(2)}</s>}
                      <strong>${d.salePrice.toFixed(2)}</strong>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        <aside className="glass panel wishlist">
          <div className="panel__label">// wishlist [{wishlist.items.length}]</div>
          {wishlist.items.length === 0 && <p className="muted">&gt; empty. select games from results.</p>}
          <ul>
            {wishlist.items.map((item) => {
              const hit = meetsTarget(item);
              return (
                <li key={item.dealID} className={`wish ${hit ? "wish--hit" : ""}`}>
                  <div className="wish__top">
                    <div className="wish__title">{item.title}</div>
                    <button className="icon-btn" aria-label={`Remove ${item.title}`} onClick={() => wishlist.remove(item.dealID)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                  <div className="deal__meta">
                    {storeById.get(item.storeID)?.name} · ${item.price.toFixed(2)}
                    {item.savings > 0 && <span className="discount">-{item.savings}%</span>}
                    <a
                      href={`https://www.cheapshark.com/redirect?dealID=${encodeURIComponent(decodeURIComponent(item.dealID))}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="Open in store"
                    >
                      <ExternalLink size={12} />
                    </a>
                  </div>
                  <div className="wish__targets">
                    <Target size={12} />
                    <Input
                      type="number"
                      placeholder="max $"
                      aria-label="Target price"
                      defaultValue={item.targetPrice ?? ""}
                      onChange={(e) => {
                        wishlist.update(item.dealID, { targetPrice: num(e.target.value) });
                      }}
                    />
                    <Input
                      type="number"
                      placeholder="min %"
                      aria-label="Target discount"
                      defaultValue={item.targetDiscount ?? ""}
                      onChange={(e) => {
                        wishlist.update(item.dealID, { targetDiscount: num(e.target.value) });
                      }}
                    />
                  </div>
                  {hit && <div className="wish__hit">&gt; TARGET HIT — buy now</div>}
                </li>
              );
            })}
          </ul>
        </aside>
      </main>
    </div>
  );
}
