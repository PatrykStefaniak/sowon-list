import { focusManager, type QueryClient } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { getRouter } from "@/router";
import { mockApi } from "./mock-api";

let client: QueryClient;
export const renderPage = async (location = "/") => {
  const router = getRouter(createMemoryHistory({ initialEntries: [location] }));
  client = router.options.context.queryClient;
  await router.load();
  await act(async () => {
    render(
      <StrictMode>
        <RouterProvider router={router} />
      </StrictMode>,
    );
  });
  return router;
};

beforeEach(mockApi);
afterEach(() => {
  cleanup();
  client?.clear();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
