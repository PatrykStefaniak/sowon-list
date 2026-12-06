import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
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
import { storesQuery } from "@/features/wishlist/wishlist-queries";
import { searchDeals, type Deal } from "@/lib/deals.functions";
import { createAppStore } from "@/stores/store";

vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));
vi.mock("@/lib/deals.functions", () => ({ getStores: vi.fn(), searchDeals: vi.fn() }));

const deals: Deal[] = [
  {
    dealID: "first",
    gameID: "1",
    title: "First game",
    storeID: "1",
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
    salePrice: 30,
    normalPrice: 40,
    savings: 25,
    thumb: "/second.png",
    rating: null,
  },
];
let client: QueryClient;
const renderPage = async (location = "/") => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(storesQuery.queryKey, [
    { id: "1", name: "Steam", icon: "/steam.png" },
    { id: "7", name: "GOG", icon: "/gog.png" },
  ]);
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
  render(
    <Provider store={createAppStore()}>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Provider>,
  );
  return router;
};
beforeEach(() => {
  localStorage.clear();
  vi.mocked(searchDeals).mockReset();
  vi.mocked(searchDeals).mockResolvedValue({ deals });
});
afterEach(() => {
  cleanup();
  client?.clear();
  vi.restoreAllMocks();
});

describe("Page sections", () => {
  it("searches selected stores, filters results, and persists wishlist target edits and removal", async () => {
    await renderPage();
    const runSearch = screen.getByRole("button", { name: /Run search/ });
    expect(runSearch).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Game title" }), {
      target: { value: "  game  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "GOG" }));
    fireEvent.click(runSearch);
    await screen.findByText("First game");
    fireEvent.keyDown(screen.getByRole("slider"), { key: "End" });
    await screen.findByText(/no matches/);
    expect(screen.queryByText("First game")).not.toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("slider"), { key: "Home" });
    await screen.findByText("First game");
    expect(searchDeals).toHaveBeenCalledWith({ data: { title: "game", storeIDs: ["1", "25"] } });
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

  it("restores the saved wishlist and shows search errors and empty results", async () => {
    localStorage.setItem(
      "sowon-wishlist",
      JSON.stringify([{ ...deals[0], price: 10, targetPrice: 10 }]),
    );
    vi.mocked(searchDeals)
      .mockResolvedValueOnce({ deals: [], error: "Store search is unavailable right now." })
      .mockResolvedValueOnce({ deals: [] });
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
    const router = await renderPage("/?q=old+game&stores=%5B%5D&maxPrice=15&minDiscount=30");
    const title = screen.getByRole("textbox", { name: "Game title" });
    const price = screen.getByRole("spinbutton", { name: /max price/ });
    await screen.findByText("First game");
    expect(title).toHaveValue("old game");
    expect(price).toHaveValue(15);
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "30");
    expect(screen.getByRole("button", { name: "Steam" })).toHaveAttribute("aria-pressed", "false");
    expect(searchDeals).toHaveBeenLastCalledWith({ data: { title: "old game", storeIDs: [] } });
    expect(screen.queryByText("Second game")).not.toBeInTheDocument();

    fireEvent.change(title, { target: { value: "new game" } });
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
      stores: [],
      minDiscount: 30,
    });
    expect(screen.getByRole("button", { name: /add to wishlist/i })).toBeDisabled();

    await act(async () => router.history.back());
    await waitFor(() => {
      expect(screen.getByRole("textbox", { name: "Game title" })).toHaveValue("old game");
    });
    expect(router.state.location.search).toMatchObject({ q: "old game", minDiscount: 30 });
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
    expect(searchDeals).toHaveBeenCalledWith({
      data: { title: "game", storeIDs: ["1", "7", "25"] },
    });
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
