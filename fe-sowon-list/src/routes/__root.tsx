import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, createRootRouteWithContext } from "@tanstack/react-router";
import { Provider } from "react-redux";
import type { AppStore } from "@/stores/store";

import { TooltipProvider } from "@/components/common/tooltip";
import { ErrorPage } from "@/components/layout/error-page";
import { NotFoundPage } from "@/components/layout/not-found-page";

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
  takeVerificationToken: () => string | null | undefined;
}>()({
  component: RootComponent,
  notFoundComponent: NotFoundPage,
  errorComponent: ErrorPage,
});
