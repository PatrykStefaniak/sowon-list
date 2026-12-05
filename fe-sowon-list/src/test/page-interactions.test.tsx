import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WishlistPage } from "@/features/wishlist/wishlist-page";
import { storesQuery } from "@/features/wishlist/wishlist-queries";
import { searchDeals, type Deal } from "@/lib/deals.functions";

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
const renderPage = () => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(storesQuery.queryKey, [
    { id: "1", name: "Steam", icon: "/steam.png" },
    { id: "7", name: "GOG", icon: "/gog.png" },
  ]);
  return render(
    <QueryClientProvider client={client}>
      <WishlistPage />
    </QueryClientProvider>,
  );
};
beforeEach(() => {
  localStorage.clear();
  vi.mocked(searchDeals).mockReset();
  vi.mocked(searchDeals).mockResolvedValue({ deals });
});
afterEach(() => {
  cleanup();
  client?.clear();
});

describe("Page sections", () => {
  it("searches selected stores, filters results, and persists wishlist target edits and removal", async () => {
    renderPage();
    const runSearch = screen.getByRole("button", { name: /Run search/ });
    expect(runSearch).toBeDisabled();
    fireEvent.change(screen.getByRole("textbox", { name: "Game title" }), {
      target: { value: "  game  " },
    });
    fireEvent.click(screen.getByRole("button", { name: "GOG" }));
    fireEvent.click(runSearch);
    await screen.findByText("First game");
    fireEvent.keyDown(screen.getByRole("slider"), { key: "End" });
    expect(screen.queryByText("First game")).not.toBeInTheDocument();
    expect(screen.getByText(/no matches/)).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole("slider"), { key: "Home" });
    expect(screen.getByText("First game")).toBeInTheDocument();
    expect(searchDeals).toHaveBeenCalledWith({ data: { title: "game", storeIDs: ["1", "25"] } });
    fireEvent.change(screen.getByRole("spinbutton", { name: /max price/ }), {
      target: { value: "15" },
    });
    expect(screen.queryByText("Second game")).not.toBeInTheDocument();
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
    renderPage();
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
});
