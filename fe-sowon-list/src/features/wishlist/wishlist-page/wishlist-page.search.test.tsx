import { act, cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { stores, deals, savedGame, savedResponse, storeResponse } from "@/test/fixtures";
import { getStores, searchDeals, getWishlist, expectSearch } from "@/test/mock-api";
import { renderPage } from "@/test/render-page";

describe("Search and store filters", () => {
  it("uses a shared URL's store filter and keeps the wishlist usable before the catalog loads", async () => {
    let finishCatalogRequest: (value: Response) => void = () => {};
    getStores.mockReturnValueOnce(
      new Promise((resolve) => {
        finishCatalogRequest = resolve;
      }),
    );
    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    await renderPage("/?q=game&stores=%5B%22cheapshark%3A1%22%5D");

    expect(screen.getByText(/Loading stores/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "US-only stores" })).not.toBeInTheDocument();
    await waitFor(() => expectSearch("game", ["cheapshark:1"]));
    const wishlist = await screen.findByRole("complementary");
    expect(await within(wishlist).findByText("First game")).toBeInTheDocument();
    fireEvent.click(within(wishlist).getByRole("button", { name: "Remove First game" }));
    await waitFor(() => expect(within(wishlist).queryByText("First game")).not.toBeInTheDocument());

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
    const page = await renderPage();
    const client = page.options.context.queryClient;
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

  it("sends regional and US picks and identifies stores that could not be searched", async () => {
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
    expect(screen.getByRole("status")).toHaveTextContent("Could not search: Steam.");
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
    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    searchDeals
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ deals: [], unsearchedStores: [] }));
    await renderPage();
    const wishlist = await screen.findByRole("complementary");
    expect(await within(wishlist).findByText("First game")).toBeInTheDocument();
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
    await screen.findByRole("complementary");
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

  it("falls back safely from malformed URL fields", async () => {
    await renderPage("/?q=game&stores=not-an-array&maxPrice=-5&minDiscount=100");

    await screen.findByText("First game");
    expectSearch("game", []);
    expect(screen.getByRole("spinbutton", { name: /max price/ })).toHaveValue(null);
    expect(screen.getByRole("slider")).toHaveAttribute("aria-valuenow", "0");
  });
});
