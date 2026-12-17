import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Deal } from "@/lib/deals-api";
import { deals, savedGame, savedResponse, stores, storeResponse } from "@/test/fixtures";
import {
  deleteWishlist,
  expectSearch,
  getStores,
  getWishlist,
  patchWishlist,
  postWishlist,
  searchDeals,
} from "@/test/mock-api";
import { renderPage } from "@/test/render-page";

const direct = (storeId: string, region: string, currency: string, salePrice = 10): Deal => ({
  storeId,
  region,
  currency,
  salePrice,
  productId: "1",
  title: "Game at " + storeId,
  url: "https://example.com/" + storeId,
  thumb: null,
  rating: null,
  normalPrice: salePrice * 2,
  savings: 50,
});
const results = (...offers: Deal[]) => Response.json({ deals: offers, unsearchedStores: [] });
const changeCountry = (value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name: "Country" }), { target: { value } });
const price = (amount: number, currency: string) =>
  new Intl.NumberFormat(undefined, { style: "currency", currency })
    .format(amount)
    .replace(/\s/g, " ");

describe("Regional wishlist", () => {
  it("switches markets during a request without submitting drafts or showing late results", async () => {
    let finish!: (response: Response) => void;
    searchDeals
      .mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      )
      .mockResolvedValueOnce(results(direct("steam", "PL", "PLN", 40.49)))
      .mockResolvedValueOnce(results(direct("steam", "ES", "EUR", 9.69)));
    const router = await renderPage(
      "/?q=game&stores=%5B%22steam%22,%22cheapshark%3A1%22%5D&maxPrice=5&minDiscount=20",
    );
    await waitFor(() => expectSearch("game", ["cheapshark:1", "steam"]));
    const input = screen.getByRole("textbox", { name: "Game title" });
    fireEvent.change(input, { target: { value: "unfinished" } });
    const regional = within(await screen.findByRole("list", { name: "Regional stores" }));
    fireEvent.click(regional.getByRole("button", { name: "GOG" }));
    changeCountry("PL");
    await screen.findByText(price(40.49, "PLN"));
    expectSearch("game", ["steam"], "PL");
    expect(router.state.location.search).toMatchObject({
      q: "game",
      region: "PL",
      stores: ["steam"],
      minDiscount: 20,
    });
    expect(router.state.location.search).not.toHaveProperty("maxPrice");
    expect(screen.getByRole("spinbutton", { name: /max price.*PLN/ })).toHaveValue(null);
    expect(screen.queryByRole("list", { name: "US-only stores" })).not.toBeInTheDocument();
    expect(input).toHaveValue("unfinished");
    expect(regional.getByRole("button", { name: "GOG", pressed: true })).toBeInTheDocument();
    await act(async () => finish(results(...deals)));
    expect(screen.queryByText("First game")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Game at steam" }));
    expect(screen.getByRole("button", { name: /Add 1 to wishlist/ })).toBeEnabled();
    changeCountry("ES");
    await screen.findByText(price(9.69, "EUR"));
    expectSearch("game", ["steam"], "ES");
    expect(screen.getByRole("checkbox", { name: "Select Game at steam" })).not.toBeChecked();
    expect(searchDeals).toHaveBeenCalledTimes(3);
  });

  it("does not restore the previous catalog version when the network is down", async () => {
    localStorage.setItem("sowon-store-catalog-v2", JSON.stringify(stores));
    getStores.mockRejectedValueOnce(new Error("offline"));
    await renderPage();
    await screen.findByRole("alert");
    expect(screen.queryByRole("option", { name: /Poland/ })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Country" })).toBeDisabled();
  });

  it("uses only advertised markets and disables incompatible stores", async () => {
    getStores.mockResolvedValueOnce(
      storeResponse({
        ...stores,
        regionalStores: [
          { ...stores.regionalStores[0]!, markets: { PL: "PLN" } },
          { ...stores.regionalStores[1]!, markets: { US: "USD" } },
          {
            id: "epic-games",
            name: "Epic",
            markets: { JP: "JPY" },
            baseUrl: null,
            searchAvailable: false,
          },
        ],
      }),
    );
    await renderPage();
    await screen.findByRole("option", { name: /Poland/ });
    expect(screen.queryByRole("option", { name: /Japan/ })).not.toBeInTheDocument();
    const regional = within(screen.getByRole("list", { name: "Regional stores" }));
    expect(regional.getByRole("button", { name: "GOG" })).toBeDisabled();
    changeCountry("PL");
    await waitFor(() => expect(regional.getByRole("button", { name: "GOG" })).toBeEnabled());
    expect(regional.getByRole("button", { name: "Steam" })).toBeDisabled();
    expect(regional.getByRole("button", { name: "Epic" })).toBeDisabled();
    expect(searchDeals).not.toHaveBeenCalled();
  });

  it("saves the same product ID at two retailers alongside a US deal with its original encoded ID", async () => {
    const offers = [
      direct("steam", "US", "USD"),
      direct("gog", "US", "USD"),
      { ...deals[0]!, dealID: "abc%2B%3D" },
    ];
    searchDeals.mockResolvedValueOnce(results(...offers));
    const saved = offers.map((offer) => ({
      ...savedGame,
      storeId: offer.storeId,
      title: offer.title,
      url: offer.url,
      status: "added",
    }));
    postWishlist.mockResolvedValueOnce(Response.json({ items: saved }, { status: 201 }));
    await renderPage("/?q=game");
    await screen.findByText(/empty. select games/);
    expect(await screen.findByRole("link", { name: /Open Game at steam/ })).toHaveAttribute(
      "href",
      offers[0]!.url,
    );
    expect(screen.getByRole("link", { name: /Open First game/ })).toHaveAttribute(
      "href",
      offers[2]!.url,
    );
    getWishlist.mockImplementation(async () => savedResponse(...saved));
    for (const choice of screen.getAllByRole("checkbox", { name: /Select / }))
      fireEvent.click(choice);
    fireEvent.click(screen.getByRole("button", { name: /Add 3 to wishlist/ }));
    await waitFor(() => expect(screen.getAllByText("in wishlist")).toHaveLength(3));
    expect(JSON.parse(String(postWishlist.mock.lastCall?.[0]?.body))).toEqual({
      items: [
        { storeId: "steam", productId: "1", region: "US" },
        { storeId: "gog", productId: "1", region: "US" },
        { storeId: "cheapshark:1", dealId: "abc%2B%3D", region: "US" },
      ],
    });
  });

  it("posts the submitted country and product, never browser prices or links", async () => {
    const offer = direct("gog", "PL", "PLN", 49.99);
    const item = { ...savedGame, ...offer, storeName: "GOG", currentPrice: 39.99 };
    searchDeals.mockResolvedValueOnce(results(offer));
    postWishlist.mockResolvedValueOnce(
      Response.json({ items: [{ ...item, status: "added" }] }, { status: 201 }),
    );
    await renderPage("/?q=game&region=PL");
    await screen.findByText(/empty. select games/);
    getWishlist.mockImplementation(async () => savedResponse(item));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select Game at gog" }));
    fireEvent.click(screen.getByRole("button", { name: /Add 1 to wishlist/ }));
    const wishlist = within(screen.getByRole("complementary"));
    await wishlist.findByText(price(39.99, "PLN"));
    expect(JSON.parse(String(postWishlist.mock.lastCall?.[0]?.body))).toEqual({
      items: [{ storeId: "gog", productId: "1", region: "PL" }],
    });
  });

  it("separates saved markets, formats yen and edits or removes only the chosen listing", async () => {
    const offer = direct("steam", "JP", "JPY", 1400);
    const jp = { ...savedGame, ...offer, currentPrice: 1400 };
    const pl = { ...jp, region: "PL", currency: "PLN", currentPrice: 40.49 };
    getWishlist.mockImplementation(async () => savedResponse(pl, jp));
    searchDeals.mockResolvedValueOnce(results(offer));
    patchWishlist.mockResolvedValueOnce(Response.json({ ...jp, targetPrice: 1500 }));
    await renderPage("/?region=JP&q=game");

    const list = within(await screen.findByRole("complementary"));
    await list.findByText(price(1400, "JPY"));
    expect(await screen.findByRole("checkbox", { name: "Select Game at steam" })).toBeDisabled();
    const row = within(list.getByText("JP").closest("li")!);
    fireEvent.change(row.getByRole("textbox", { name: "Target price" }), {
      target: { value: "1500" },
    });
    fireEvent.click(row.getByRole("button", { name: "Save target" }));
    await row.findByText("Target: " + price(1500, "JPY"));
    expect(patchWishlist.mock.lastCall?.[0].searchParams.get("region")).toBe("JP");
    fireEvent.click(row.getByRole("button", { name: "Remove Game at steam" }));
    await waitFor(() => expect(list.queryByText("JP")).not.toBeInTheDocument());
    expect(deleteWishlist.mock.lastCall?.[0].searchParams.get("region")).toBe("JP");
    expect(list.getByText(price(40.49, "PLN"))).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select Game at steam" })).toBeEnabled();
  });

  it("reports partial outages without suggesting a different filter or warning about unimplemented stores", async () => {
    searchDeals.mockResolvedValueOnce(
      Response.json({
        deals: [],
        unsearchedStores: [
          { storeId: "steam", reason: "timeout" },
          { storeId: "epic-games", reason: "search_not_implemented" },
        ],
      }),
    );
    await renderPage("/?q=game&region=ES");
    await screen.findByText("Could not search: Steam.");
    expect(screen.queryByText(/no matches/)).not.toBeInTheDocument();
  });
});
