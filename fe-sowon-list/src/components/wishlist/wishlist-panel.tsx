import type { Store } from "@/lib/deals.functions";
import type { WishItem } from "@/lib/wishlist";
import { WishlistItem } from "./wishlist-item";
type WishlistPanelProps = {
  items: WishItem[];
  storeById: Map<string, Store>;
  onRemove: (id: string) => void;
  onUpdate: (id: string, patch: Partial<WishItem>) => void;
};
export const WishlistPanel = ({ items, storeById, onRemove, onUpdate }: WishlistPanelProps) => (
  <aside className="glass panel wishlist">
    <div className="panel__label">// wishlist [{items.length}]</div>
    {items.length === 0 && <p className="muted">&gt; empty. select games from results.</p>}
    <ul>
      {items.map((item) => (
        <WishlistItem
          key={item.dealID}
          item={item}
          store={storeById.get(item.storeID)}
          onRemove={onRemove}
          onUpdate={onUpdate}
        />
      ))}
    </ul>
  </aside>
);
