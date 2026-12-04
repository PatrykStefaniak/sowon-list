import { Trash2, ExternalLink } from "lucide-react";
import type { Store } from "@/lib/deals.functions";
import { meetsTarget } from "@/lib/wishlist";
import { WishlistTargets, type WishlistTargetsProps } from "./wishlist-targets";
type WishlistItemProps = WishlistTargetsProps & {
  store: Store | undefined;
  onRemove: (id: string) => void;
};
export const WishlistItem = ({ item, store, onRemove, onUpdate }: WishlistItemProps) => {
  const hit = meetsTarget(item);
  return (
    <li className={`wish ${hit ? "wish--hit" : ""}`}>
      <div className="wish__top">
        <div className="wish__title">{item.title}</div>
        <button
          className="icon-btn"
          aria-label={`Remove ${item.title}`}
          onClick={() => onRemove(item.dealID)}
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="deal__meta">
        {store?.name} · ${item.price.toFixed(2)}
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
      <WishlistTargets item={item} onUpdate={onUpdate} />
      {hit && <div className="wish__hit">&gt; TARGET HIT — buy now</div>}
    </li>
  );
};
