import { useEffect } from "react";
import { AccountPanel } from "@/components/account/account-panel/account-panel";
import { AppHeader } from "@/components/layout/app-header/app-header";
import { SearchPanel } from "@/components/search/search-panel/search-panel";
import { ResultsPanel } from "@/components/results/results-panel/results-panel";
import { WishlistPanel } from "@/components/wishlist/wishlist-panel/wishlist-panel";
import { getSearchIdentity, homeRoute } from "@/features/wishlist/home-search";
import { useWishlist } from "@/features/wishlist/use-wishlist";
import { useSession } from "@/hooks/use-session";
import { useAppStore } from "@/stores/use-app-store";
import { searchUiSlice } from "@/stores/search-ui-slice";
import "./wishlist-page.scss";

export const WishlistPage = () => {
  const store = useAppStore();
  const { account } = useSession();
  const wishlist = useWishlist(account?.accountId);
  const { q, stores = [], region = "US" } = homeRoute.useSearch();
  const identity = getSearchIdentity(q, stores, region);

  useEffect(() => {
    store.dispatch(searchUiSlice.actions.searchChanged(identity));
  }, [store, identity]);

  return (
    <div className="sowon">
      <div className="sowon__grid-bg" aria-hidden />
      <AppHeader />

      <main className="sowon__layout">
        <section className="sowon__main">
          <SearchPanel />
          <ResultsPanel accountId={account?.accountId} wishlist={wishlist} />
        </section>

        <div className="sowon__sidebar">
          <AccountPanel />
          {account && <WishlistPanel key={account.accountId} wishlist={wishlist} />}
        </div>
      </main>
    </div>
  );
};
