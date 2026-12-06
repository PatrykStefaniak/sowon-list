import { useMemo } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { storesQuery } from "@/features/wishlist/wishlist-queries";
import { wishlistSlice } from "@/stores/wishlist-slice";
import { useAppDispatch, useAppSelector } from "@/stores/use-app-store";
import { WishlistItem } from "./wishlist-item";

export const WishlistPanel = () => {
  const { data: stores } = useSuspenseQuery(storesQuery);
  const storeById = useMemo(() => new Map(stores.map((store) => [store.id, store])), [stores]);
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
            store={storeById.get(item.storeID)}
            onRemove={(id) => dispatch(wishlistSlice.actions.itemRemoved(id))}
            onUpdate={(id, patch) => dispatch(wishlistSlice.actions.targetsUpdated({ id, patch }))}
          />
        ))}
      </ul>
    </aside>
  );
};
