import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, createRootRouteWithContext } from "@tanstack/react-router";
import { Provider } from "react-redux";
import type { AccountEmailLink } from "@/lib/account-email-link";
import type { AppStore } from "@/stores/store";

import { TooltipProvider } from "@/components/common/tooltip/tooltip";
import { ErrorPage } from "@/components/layout/error-page/error-page";
import { NotFoundPage } from "@/components/layout/not-found-page/not-found-page";

const RootComponent = () => {
  const { queryClient, store } = Route.useRouteContext();

  return (
    <TooltipProvider>
      <QueryClientProvider client={queryClient}>
        <Provider store={store}>
          <Outlet />
        </Provider>
      </QueryClientProvider>
    </TooltipProvider>
  );
};

export const Route = createRootRouteWithContext<{
  queryClient: QueryClient;
  store: AppStore;
  takeAccountEmailLink: () => AccountEmailLink | undefined;
  googleSignInFailed: boolean;
  googleDeletionAccountId: string | undefined;
}>()({
  component: RootComponent,
  notFoundComponent: NotFoundPage,
  errorComponent: ErrorPage,
});
