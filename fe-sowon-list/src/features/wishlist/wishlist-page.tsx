import { useEffect } from "react";
import { AccountPanel } from "@/components/account/account-panel";
import { AppHeader } from "@/components/layout/app-header";
import { SearchPanel } from "@/components/search/search-panel";
import { ResultsPanel } from "@/components/results/results-panel";
import { WishlistPanel } from "@/components/wishlist/wishlist-panel";
import { getSearchIdentity, homeRoute } from "@/features/wishlist/home-search";
import { useSession } from "@/hooks/use-session";
import { useAppStore } from "@/stores/use-app-store";
import { loadWishlist } from "@/lib/wishlist";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { wishlistSlice } from "@/stores/wishlist-slice";

export const WishlistPage = () => {
  const store = useAppStore();
  const { account } = useSession();
  const { q, stores = [] } = homeRoute.useSearch();
  const identity = getSearchIdentity(q, stores);

  useEffect(() => {
    store.dispatch(searchUiSlice.actions.searchChanged(identity));
  }, [store, identity]);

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
          <SearchPanel />
          <ResultsPanel />
        </section>

        <div className="sowon__sidebar">
          <AccountPanel />
          {account && <WishlistPanel />}
        </div>
      </main>
    </div>
  );
};
