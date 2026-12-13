import { QueryClient } from "@tanstack/react-query";
import { createBrowserHistory, createRouter, type RouterHistory } from "@tanstack/react-router";
import { readAccountEmailLink } from "@/lib/account-email-link";
import { routeTree } from "./routeTree.gen";
import { createAppStore } from "./stores/store";

export const getRouter = (history: RouterHistory = createBrowserHistory()) => {
  const queryClient = new QueryClient();
  const store = createAppStore();
  const { pathname, search, hash } = history.location;
  let emailLink = readAccountEmailLink(pathname, hash);
  const searchParams = new URLSearchParams(search);
  const googleSignInFailed = pathname === "/" && searchParams.get("googleSignIn") === "failed";

  if (emailLink) {
    // Keep the email token out of the router location and browser history.
    history.replace(`/${search}`);
    history.flush();
  } else if (googleSignInFailed) {
    searchParams.delete("googleSignIn");
    const remaining = searchParams.size ? `?${searchParams}` : "";
    history.replace(`/${remaining}${hash}`);
    history.flush();
  }

  const takeAccountEmailLink = () => {
    const link = emailLink;
    emailLink = undefined;
    return link;
  };

  const router = createRouter({
    history,
    routeTree,
    context: { queryClient, store, takeAccountEmailLink, googleSignInFailed },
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
