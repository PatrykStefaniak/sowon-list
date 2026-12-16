import { Button } from "@/components/common/button/button";
import type { WishlistState } from "@/features/wishlist/use-wishlist";
import { wishlistListingId } from "@/lib/wishlist";
import { WishlistItem } from "@/components/wishlist/wishlist-item/wishlist-item";
import "./wishlist-panel.scss";

export const WishlistPanel = ({ wishlist }: { wishlist: WishlistState }) => {
  const { items, loading, error, busy, canWrite, reload, remove, update } = wishlist;
  return (
    <aside className="glass panel wishlist" aria-label="Wishlist">
      <div className="panel__label">// wishlist {items ? `[${items.length}]` : ""}</div>
      {loading && !busy && (
        <p className="muted" role="status">
          Loading wishlist…
        </p>
      )}
      {busy && (
        <p className="muted" role="status">
          Saving wishlist changes…
        </p>
      )}
      {error && (
        <div>
          <p className="error" role="alert">
            Could not load your wishlist.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={loading || busy}
            onClick={reload}
          >
            Reload wishlist
          </Button>
        </div>
      )}
      {!loading && !error && items?.length === 0 && (
        <p className="muted">&gt; empty. select games from results.</p>
      )}
      {items && items.length > 0 && (
        <ul>
          {items.map((item) => (
            <WishlistItem
              key={wishlistListingId(item)}
              item={item}
              disabled={!canWrite}
              onRemove={() => remove(item)}
              onUpdate={(target) => update(item, target)}
            />
          ))}
        </ul>
      )}
    </aside>
  );
};
