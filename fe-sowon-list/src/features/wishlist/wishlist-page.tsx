import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { AccountPanel } from "@/components/account/account-panel";
import { AppHeader } from "@/components/layout/app-header";
import { SearchPanel } from "@/components/search/search-panel";
import { ResultsPanel } from "@/components/results/results-panel";
import { WishlistPanel } from "@/components/wishlist/wishlist-panel";
import { getSearchIdentity, homeRoute } from "@/features/wishlist/home-search";
import { useAppStore } from "@/stores/use-app-store";
import { getCurrentAccount, type Account } from "@/lib/auth-api";
import { loadWishlist } from "@/lib/wishlist";
import { searchUiSlice } from "@/stores/search-ui-slice";
import { wishlistSlice } from "@/stores/wishlist-slice";

const accountQueryKey = ["current-account"] as const;

export const WishlistPage = () => {
  const store = useAppStore();
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: accountQueryKey,
    queryFn: ({ signal }) => getCurrentAccount(signal),
    retry: false,
  });
  const account = session.isError ? undefined : session.data;
  const signedIn = Boolean(account);

  const onSignIn = async (account: Account) => {
    await queryClient.cancelQueries({ queryKey: accountQueryKey });
    queryClient.setQueryData(accountQueryKey, account);
  };

  const { q, stores = [] } = homeRoute.useSearch();
  const { takeVerificationToken } = homeRoute.useRouteContext();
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
          <ResultsPanel signedIn={signedIn} />
        </section>

        <div className="sowon__sidebar">
          <AccountPanel
            account={account}
            onRetry={
              session.isError && !session.isFetching ? () => void session.refetch() : undefined
            }
            onSignIn={onSignIn}
            takeVerificationToken={takeVerificationToken}
          />
          {signedIn && <WishlistPanel />}
        </div>
      </main>
    </div>
  );
};
