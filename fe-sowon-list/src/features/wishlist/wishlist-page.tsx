import { useEffect } from "react";
import { AppHeader } from "@/components/layout/app-header";
import { SearchPanel } from "@/components/search/search-panel";
import { ResultsPanel } from "@/components/results/results-panel";
import { WishlistPanel } from "@/components/wishlist/wishlist-panel";
import { useStores } from "@/hooks/use-stores";
import { useAppStore } from "@/stores/use-app-store";
import { loadWishlist } from "@/lib/wishlist";
import { wishlistSlice } from "@/stores/wishlist-slice";

export const WishlistPage = () => {
  const store = useAppStore();
  const retryStores = useStores();
  useEffect(() => {
    if (!store.getState().wishlist.ready) {
      store.dispatch(wishlistSlice.actions.hydrated(loadWishlist()));
    }
  }, [store]);

  return (
    <div className="sowon">
      <div className="sowon__grid-bg" aria-hidden />
      <AppHeader />

      <main className="sowon__layout">
        <section className="sowon__main">
          <SearchPanel onRetryStores={retryStores} />
          <ResultsPanel />
        </section>

        <WishlistPanel />
      </main>
    </div>
  );
};
