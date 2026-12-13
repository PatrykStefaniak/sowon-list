import { QueryClient } from "@tanstack/react-query";
import { createBrowserHistory, createRouter, type RouterHistory } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { createAppStore } from "./stores/store";

export const getRouter = (history: RouterHistory = createBrowserHistory()) => {
  const queryClient = new QueryClient();
  const store = createAppStore();
  const { pathname, search, hash } = history.location;
  let verificationToken: string | null | undefined;

  if (pathname === "/verify-email" || pathname === "/verify-email/") {
    const token = new URLSearchParams(hash.slice(1)).get("token");
    verificationToken = token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
    // Keep the email token out of the router location and browser history.
    history.replace(`/${search}`);
    history.flush();
  }

  const takeVerificationToken = () => {
    const token = verificationToken;
    verificationToken = undefined;
    return token;
  };

  const router = createRouter({
    history,
    routeTree,
    context: { queryClient, store, takeVerificationToken },
    scrollRestoration: true,
    // Lets Query own freshness; set caching defaults on the QueryClient, not the router.
    defaultPreloadStaleTime: 0,
  });

  return router;
};

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
