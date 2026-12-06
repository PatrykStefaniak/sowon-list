import { wishlistSlice } from "@/stores/wishlist-slice";
import { useAppDispatch, useAppSelector } from "@/stores/use-app-store";
import { WishlistItem } from "./wishlist-item";

export const WishlistPanel = () => {
  const items = useAppSelector((state) => state.wishlist.items);
  const dispatch = useAppDispatch();

  return (
    <aside className="glass panel wishlist">
      <div className="panel__label">// wishlist [{items.length}]</div>
      {items.length === 0 && <p className="muted">&gt; empty. select games from results.</p>}
      <ul>
        {items.map((item) => (
          <WishlistItem
            key={item.dealID}
            item={item}
            onRemove={(id) => dispatch(wishlistSlice.actions.itemRemoved(id))}
            onUpdate={(id, patch) => dispatch(wishlistSlice.actions.targetsUpdated({ id, patch }))}
          />
        ))}
      </ul>
    </aside>
  );
};
