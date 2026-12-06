import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { validateHomeSearch } from "@/features/wishlist/home-search";
import { WishlistPage } from "@/features/wishlist/wishlist-page";
import type { Deal } from "@/lib/deals-api";
import type { CatalogSnapshot } from "@/lib/store-catalog";
import { createAppStore } from "@/stores/store";

const getStores = vi.fn<() => Promise<Response>>();
const searchDeals = vi.fn<(url: URL) => Promise<Response>>();

const expectSearch = (title: string, storeIds: string[]) => {
  const url = searchDeals.mock.lastCall?.[0];
  expect(url?.searchParams.get("title")).toBe(title);
  expect(url?.searchParams.get("region")).toBe("US");
  expect(url?.searchParams.getAll("storeIds")).toEqual(storeIds);
  expect(url?.searchParams.has("maxPrice")).toBe(false);
};

const stores: CatalogSnapshot = {
  regionalStores: [
    { id: "gog", name: "GOG", baseUrl: null, searchAvailable: false },
    {
      id: "steam",
      name: "Steam",
      baseUrl: "https://store.steampowered.com",
      searchAvailable: false,
    },
  ],
  usOnlyStores: [
    { id: "cheapshark:125", name: "Epic Games", region: "US" },
    { id: "cheapshark:7", name: "GOG", region: "US" },
    { id: "cheapshark:1", name: "Steam", region: "US" },
  ],
  usCatalogStatus: "fresh",
};

const deals: Deal[] = [
  {
    dealID: "first",
    gameID: "1",
    title: "First game",
    storeID: "1",
    storeId: "cheapshark:1",
    region: "US",
    currency: "USD",
    salePrice: 10,
    normalPrice: 20,
    savings: 50,
    thumb: "/first.png",
    rating: "Positive",
  },
  {
    dealID: "second",
    gameID: "2",
    title: "Second game",
    storeID: "7",
    storeId: "cheapshark:7",
    region: "US",
    currency: "USD",
    salePrice: 30,
    normalPrice: 40,
    savings: 25,
    thumb: "/second.png",
    rating: null,
  },
];

const storeResponse = ({ usCatalogStatus, ...catalog }: CatalogSnapshot) =>
  Response.json(catalog, {
    headers: usCatalogStatus ? { "CheapShark-Catalog-Status": usCatalogStatus } : {},
  });

let client: QueryClient;
const renderPage = async (location = "/") => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRoute();
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    validateSearch: validateHomeSearch,
    component: WishlistPage,
  });
  const router = createRouter({
    routeTree: root.addChildren([home]),
    history: createMemoryHistory({ initialEntries: [location] }),
  });
  await router.load();
  await act(async () => {
    render(
      <StrictMode>
        <Provider store={createAppStore()}>
          <QueryClientProvider client={client}>
            <RouterProvider router={router} />
          </QueryClientProvider>
        </Provider>
      </StrictMode>,
    );
  });
  return router;
};
beforeEach(() => {
  localStorage.clear();
  getStores.mockReset().mockImplementation(async () => storeResponse(stores));
  searchDeals.mockReset().mockImplementation(async () =>
    Response.json({
      deals,
      unsearchedStores: [],
    }),
  );
  vi.stubGlobal("fetch", async (path: string, options?: RequestInit) => {
    if (path === "/api/stores") return getStores();
    if (path.startsWith("/api/deals/search?")) {
      // StrictMode can cancel a query before it reaches the server.
      await Promise.resolve();
      options?.signal?.throwIfAborted();
      return searchDeals(new URL(path, "http://localhost"));
    }
    throw new Error(`Unexpected request: ${path}`);
  });
});
afterEach(() => {
  cleanup();
  client?.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Page sections", () => {
  it("searches selected stores, filters results, and persists wishlist target edits and removal", async () => {
    await renderPage();
    const catalog = await screen.findByRole("list", { name: "US-only stores" });
    const regional = screen.getByRole("list", { name: "Regional stores" });
    expect(
      regional.compareDocumentPosition(catalog) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(regional).getByRole("button", { name: "Steam", pressed: false })).toBeEnabled();
    expect(
      within(catalog)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Epic Games", "GOG", "Steam"]);
    expect(getStores).toHaveBeenCalledTimes(1);
    const runSearch = screen.getByRole("button", { name: /Run search/ });
    expect(runSearch).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Game title" }), {
      target: { value: "  game  " },
    });
    const steam = within(catalog).getByRole("button", { name: "Steam" });
    expect(steam).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(steam);
    expect(steam).toHaveAttribute("aria-pressed", "true");
    expect(searchDeals).not.toHaveBeenCalled();
    fireEvent.click(runSearch);
    await screen.findByText("First game");
    fireEvent.keyDown(screen.getByRole("slider"), { key: "End" });
    await screen.findByText(/no matches/);
    expect(screen.queryByText("First game")).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("slider"), { key: "Home" });
    await screen.findByText("First game");
    expectSearch("game", ["cheapshark:1"]);
    fireEvent.change(screen.getByRole("spinbutton", { name: /max price/ }), {
      target: { value: "15" },
    });
    await waitFor(() => expect(screen.queryByText("Second game")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("checkbox", { name: "Select First game" }));
    fireEvent.click(screen.getByRole("button", { name: /Add 1 to wishlist/ }));
    const wishlist = screen.getByRole("complementary");
    expect(within(wishlist).getByText("First game")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select First game" })).toBeDisabled();
    fireEvent.change(within(wishlist).getByRole("spinbutton", { name: "Target price" }), {
      target: { value: "10" },
    });
    expect(within(wishlist).getByText(/TARGET HIT/)).toBeInTheDocument();
    fireEvent.change(within(wishlist).getByRole("spinbutton", { name: "Target discount" }), {
      target: { value: "60" },
    });
    expect(within(wishlist).queryByText(/TARGET HIT/)).not.toBeInTheDocument();
    fireEvent.change(within(wishlist).getByRole("spinbutton", { name: "Target discount" }), {
      target: { value: "" },
    });
    expect(within(wishlist).getByText(/TARGET HIT/)).toBeInTheDocument();
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem("sowon-wishlist")!)).toEqual([
        expect.objectContaining({ dealID: "first", targetPrice: 10 }),
      ]),
    );
    fireEvent.click(within(wishlist).getByRole("button", { name: "Remove First game" }));
    await waitFor(() => expect(localStorage.getItem("sowon-wishlist")).toBe("[]"));
    expect(screen.getByRole("checkbox", { name: "Select First game" })).toBeEnabled();
  });

  it("uses a shared URL's store filter and keeps the wishlist usable before the catalog loads", async () => {
    let finishCatalogRequest: (value: Response) => void = () => {};
    getStores.mockReturnValueOnce(
      new Promise((resolve) => {
        finishCatalogRequest = resolve;
      }),
    );
    localStorage.setItem("sowon-wishlist", JSON.stringify([{ ...deals[0], price: 10 }]));
    await renderPage("/?q=game&stores=%5B%22cheapshark%3A1%22%5D");

    expect(screen.getByRole("status")).toHaveTextContent("Loading stores");
    expect(screen.queryByRole("list", { name: "US-only stores" })).not.toBeInTheDocument();
    await waitFor(() => expectSearch("game", ["cheapshark:1"]));
    const wishlist = screen.getByRole("complementary");
    expect(within(wishlist).getByText("First game")).toBeInTheDocument();
    fireEvent.click(within(wishlist).getByRole("button", { name: "Remove First game" }));
    expect(within(wishlist).queryByText("First game")).not.toBeInTheDocument();

    await act(async () => finishCatalogRequest(storeResponse(stores)));
    const usStores = screen.getByRole("list", { name: "US-only stores" });
    expect(
      within(usStores).getByRole("button", { name: "Steam", pressed: true }),
    ).toBeInTheDocument();
    expect(searchDeals).toHaveBeenCalledTimes(1);
    expect(getStores).toHaveBeenCalledTimes(1);
  });

  it("shows a first-load error without inventing stores and allows an unfiltered search", async () => {
    localStorage.setItem("sowon-store-catalog", JSON.stringify(stores.regionalStores));
    getStores.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await renderPage("/?q=game");

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the store catalog.");
    expect(screen.queryByRole("list", { name: "Regional stores" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "US-only stores" })).not.toBeInTheDocument();
    await waitFor(() => expectSearch("game", []));
    fireEvent.click(screen.getByRole("button", { name: "Retry loading stores" }));
    await screen.findByRole("list", { name: "US-only stores" });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("uses the last successful catalog during an outage and replaces it on retry", async () => {
    await renderPage();
    await screen.findByRole("list", { name: "US-only stores" });
    cleanup();
    client.clear();

    getStores.mockRejectedValueOnce(new Error("Backend unavailable"));
    getStores.mockResolvedValueOnce(
      storeResponse({ ...stores, regionalStores: [], usOnlyStores: [] }),
    );
    await renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Showing the last loaded store list.",
    );
    expect(screen.getByRole("list", { name: "Regional stores" })).toBeInTheDocument();
    const epic = screen.getByRole("button", { name: "Epic Games" });
    fireEvent.click(epic);
    expect(epic).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(epic);
    expect(epic).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(epic);
    fireEvent.change(screen.getByRole("textbox", { name: "Game title" }), {
      target: { value: "game" },
    });
    fireEvent.click(screen.getByRole("button", { name: /run search/i }));
    await waitFor(() => expectSearch("game", ["cheapshark:125"]));

    fireEvent.click(screen.getByRole("button", { name: "Retry loading stores" }));
    expect(await screen.findByText("No US-only stores in the catalog.")).toBeInTheDocument();
    expect(screen.getByText("No regional stores in the catalog.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(getStores).toHaveBeenCalledTimes(3);
    fireEvent.click(screen.getByRole("button", { name: "Clear store filters" }));
    fireEvent.click(screen.getByRole("button", { name: /run search/i }));
    await waitFor(() => expectSearch("game", []));
  });

  it("keeps regional stores visible when US-only stores are unavailable and can retry", async () => {
    getStores.mockResolvedValueOnce(
      storeResponse({
        ...stores,
        usOnlyStores: [],
        usCatalogStatus: "unavailable",
      }),
    );
    await renderPage();
    expect(await screen.findByText("No US-only stores in the catalog.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Regional stores" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Retry loading stores" }));
    await screen.findByRole("list", { name: "US-only stores" });
    expect(getStores).toHaveBeenCalledTimes(2);
  });

  it("sends regional and US picks to the backend without adding a notice for unsearched stores", async () => {
    const router = await renderPage("/?q=game");
    await screen.findByText("First game");
    const regionalStores = within(screen.getByRole("list", { name: "Regional stores" }));
    const usStores = within(screen.getByRole("list", { name: "US-only stores" }));
    const regionalSteam = regionalStores.getByRole("button", { name: "Steam", pressed: false });
    const usSteam = usStores.getByRole("button", { name: "Steam", pressed: false });
    const runSearch = screen.getByRole("button", { name: /Run search/ });
    const unsearchedStores = [{ storeId: "steam", reason: "search_not_implemented" }];
    searchDeals.mockResolvedValueOnce(Response.json({ deals: [], unsearchedStores }));

    fireEvent.click(regionalSteam);
    expect(regionalSteam).toHaveAttribute("aria-pressed", "true");
    expect(usSteam).toHaveAttribute("aria-pressed", "false");
    expect(router.state.location.search).not.toHaveProperty("stores");
    fireEvent.click(runSearch);

    await waitFor(() => {
      expect(router.state.location.search.stores).toEqual(["steam"]);
      expect(screen.queryByText("First game")).not.toBeInTheDocument();
    });
    await waitFor(() => expectSearch("game", ["steam"]));
    await waitFor(() => expect(screen.queryByText(/scanning stores/)).not.toBeInTheDocument());
    expect(screen.queryByText(/no matches/)).not.toBeInTheDocument();

    searchDeals.mockResolvedValueOnce(Response.json({ deals, unsearchedStores }));
    fireEvent.click(usSteam);
    expect(usSteam).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(runSearch);
    await screen.findByText("First game");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(router.state.location.search.stores).toEqual(["cheapshark:1", "steam"]);
    expectSearch("game", ["cheapshark:1", "steam"]);
  });

  it("does not silently broaden a search when a saved filter names an unknown store", async () => {
    searchDeals.mockResolvedValueOnce(new Response(null, { status: 400 }));
    await renderPage("/?q=game&stores=%5B%22removed-store%22%5D");

    await screen.findByRole("list", { name: "US-only stores" });
    expect(screen.getByRole("button", { name: "Clear store filters" })).toBeEnabled();
    await screen.findByText(/Store search is unavailable/);
    expectSearch("game", ["removed-store"]);
    expect(searchDeals).toHaveBeenCalledTimes(1);
  });

  it("restores the saved wishlist and shows search errors and empty results", async () => {
    localStorage.setItem(
      "sowon-wishlist",
      JSON.stringify([{ ...deals[0], price: 10, targetPrice: 10 }]),
    );
    searchDeals
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ deals: [], unsearchedStores: [] }));
    await renderPage();
    expect(within(screen.getByRole("complementary")).getByText("First game")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: "Game title" }), {
      target: { value: "unavailable" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Run search/ }));
    await screen.findByText(/Store search is unavailable/);
    fireEvent.change(screen.getByRole("textbox", { name: "Game title" }), {
      target: { value: "missing" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Run search/ }));
    await screen.findByText(/no matches/);
  });

  it("restores shared filters and submitted inputs without fetching for draft or filter edits", async () => {
    const router = await renderPage("/?q=old+game&stores=%5B%221%22%5D&maxPrice=15&minDiscount=30");
    const title = screen.getByRole("textbox", { name: "Game title" });
    const price = screen.getByRole("spinbutton", { name: /max price/ });
    await screen.findByText("First game");
    const usStores = within(screen.getByRole("list", { name: "US-only stores" }));
    expect(title).toHaveValue("old game");
    expect(price).toHaveValue(15);
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "30");
    expect(usStores.getByRole("button", { name: "Steam", pressed: true })).toBeInTheDocument();
    expectSearch("old game", ["cheapshark:1"]);
    expect(screen.queryByText("Second game")).not.toBeInTheDocument();

    fireEvent.change(title, { target: { value: "new game" } });
    fireEvent.click(usStores.getByRole("button", { name: "GOG" }));
    fireEvent.change(price, { target: { value: "0" } });
    await screen.findByText(/no matches/);
    expect(title).toHaveValue("new game");
    expect(router.state.location.search).toMatchObject({ q: "old game", maxPrice: 0 });
    expect(searchDeals).toHaveBeenCalledTimes(1);

    fireEvent.change(price, { target: { value: "" } });
    await screen.findByText("First game");
    expect(router.state.location.search).not.toHaveProperty("maxPrice");
    fireEvent.click(screen.getByRole("checkbox", { name: "Select First game" }));
    fireEvent.click(screen.getByRole("button", { name: /run search/i }));
    await waitFor(() => expect(searchDeals).toHaveBeenCalledTimes(2));
    expect(router.state.location.search).toMatchObject({
      q: "new game",
      stores: ["cheapshark:1", "cheapshark:7"],
      minDiscount: 30,
    });
    expectSearch("new game", ["cheapshark:1", "cheapshark:7"]);
    expect(screen.getByRole("button", { name: /add to wishlist/i })).toBeDisabled();

    fireEvent.click(usStores.getByRole("button", { name: "Epic Games", pressed: false }));
    await act(async () => router.history.back());
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Game title" })).toHaveValue("old game");
    });
    expect(usStores.getByRole("button", { name: "GOG", pressed: false })).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({ q: "old game", minDiscount: 30 });
    await act(async () => router.history.forward());
    expect(usStores.getByRole("button", { name: "GOG", pressed: true })).toBeInTheDocument();
    expect(
      usStores.getByRole("button", { name: "Epic Games", pressed: false }),
    ).toBeInTheDocument();
  });

  it("clears selection on an identical submit and only counts visible eligible deals", async () => {
    const router = await renderPage("/?q=game");
    const deal = await screen.findByRole("checkbox", { name: "Select First game" });
    const price = screen.getByRole("spinbutton", { name: /max price/ });
    fireEvent.click(deal);
    expect(screen.getByRole("button", { name: /add 1 to wishlist/i })).toBeEnabled();

    fireEvent.change(price, { target: { value: "0" } });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /add to wishlist/i })).toBeDisabled(),
    );
    fireEvent.change(price, { target: { value: "" } });
    const selected = await screen.findByRole("button", { name: /add 1 to wishlist/i });
    expect(selected).toBeEnabled();

    const locationKey = router.state.location.state.key;
    fireEvent.click(screen.getByRole("button", { name: /run search/i }));
    expect(screen.getByRole("button", { name: /add to wishlist/i })).toBeDisabled();
    expect(router.state.location.state.key).toBe(locationKey);
    expect(searchDeals).toHaveBeenCalledTimes(1);
  });

  it("falls back safely from malformed URL fields and keeps unreadable saved data untouched", async () => {
    localStorage.setItem("sowon-wishlist", '{"unexpected":true}');
    await renderPage("/?q=game&stores=not-an-array&maxPrice=-5&minDiscount=100");

    await screen.findByText("First game");
    expectSearch("game", []);
    expect(screen.getByRole("spinbutton", { name: /max price/ })).toHaveValue(null);
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "0");
    expect(localStorage.getItem("sowon-wishlist")).toBe('{"unexpected":true}');
  });

  it("keeps the guest wishlist usable when browser storage is blocked", async () => {
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });
    await renderPage("/?q=game");

    fireEvent.click(await screen.findByRole("checkbox", { name: "Select First game" }));
    fireEvent.click(screen.getByRole("button", { name: /add 1 to wishlist/i }));
    expect(within(screen.getByRole("complementary")).getByText("First game")).toBeInTheDocument();
    expect(read).toHaveBeenCalledWith("sowon-wishlist");
    expect(write).toHaveBeenCalledWith("sowon-wishlist", expect.any(String));
  });
});
