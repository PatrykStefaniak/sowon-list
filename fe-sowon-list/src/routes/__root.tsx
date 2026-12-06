import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Outlet, createRootRouteWithContext } from "@tanstack/react-router";
import { Provider } from "react-redux";
import type { AppStore } from "@/stores/store";

import { ErrorPage } from "@/components/layout/error-page";
import { NotFoundPage } from "@/components/layout/not-found-page";

const RootComponent = () => {
  const { queryClient, store } = Route.useRouteContext();

  return (
    <QueryClientProvider client={queryClient}>
      <Provider store={store}>
        <Outlet />
      </Provider>
    </QueryClientProvider>
  );
};

export const Route = createRootRouteWithContext<{ queryClient: QueryClient; store: AppStore }>()({
  component: RootComponent,
  notFoundComponent: NotFoundPage,
  errorComponent: ErrorPage,
});
