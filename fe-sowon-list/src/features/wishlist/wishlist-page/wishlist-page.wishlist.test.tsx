import { focusManager } from "@tanstack/react-query";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Account } from "@/lib/auth-api";
import { account, deals, savedGame, savedResponse, addResponse } from "@/test/fixtures";
import {
  getStores,
  searchDeals,
  getAccount,
  getWishlist,
  postWishlist,
  patchWishlist,
  deleteWishlist,
  expectSearch,
} from "@/test/mock-api";
import { renderPage } from "@/test/render-page";

describe("Wishlist interactions", () => {
  it("matches saved offers by listing and keeps different sellers separate", async () => {
    const first = deals[0]!;
    const sameListing = { ...first, dealID: "alternative%3D", title: "Alternate offer" };
    const otherSeller = {
      ...sameListing,
      dealID: "other-seller",
      title: "Other seller offer",
      storeId: "cheapshark:7",
      storeID: "7",
    };
    searchDeals.mockImplementation(async () =>
      Response.json({ deals: [first, sameListing, otherSeller], unsearchedStores: [] }),
    );
    getWishlist.mockImplementation(async () =>
      savedResponse({
        ...savedGame,
        storeName: "Disabled shop",
        isAvailable: false,
        currentPrice: null,
        targetPrice: 10,
      }),
    );
    await renderPage("/?q=game");

    expect(await screen.findAllByText("in wishlist")).toHaveLength(2);
    expect(screen.getByRole("checkbox", { name: "Select Alternate offer" })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Select Other seller offer" })).toBeEnabled();
    const wishlist = within(screen.getByRole("complementary"));
    expect(wishlist.getByText("Disabled shop")).toBeInTheDocument();
    expect(wishlist.getByText("Price unknown")).toBeInTheDocument();
    expect(wishlist.getByText("Unavailable")).toBeInTheDocument();
    expect(wishlist.queryByText(/TARGET HIT/)).not.toBeInTheDocument();
    expect(wishlist.getByRole("textbox", { name: "Target price" })).toBeEnabled();
    expect(wishlist.getByRole("button", { name: "Remove First game" })).toBeEnabled();
  });

  it("limits batch size and keeps failed selections while honoring a store cooldown", async () => {
    const offers = Array.from({ length: 11 }, (_, i) => ({
      ...deals[0]!,
      dealID: `offer-${i}`,
      gameID: String(i),
      productId: String(i),
      title: `Offer ${i}`,
    }));
    searchDeals.mockImplementation(async () =>
      Response.json({ deals: offers, unsearchedStores: [] }),
    );
    postWishlist
      .mockResolvedValueOnce(Response.json({ itemIndex: 0 }, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 503, headers: { "Retry-After": "30" } }));
    await renderPage("/?q=game");
    const choices = await screen.findAllByRole("checkbox", { name: /Select Offer/ });
    choices.forEach((choice) => fireEvent.click(choice));
    expect(screen.getByText(/Select up to 10 listings/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add 11 to wishlist/ })).toBeDisabled();
    expect(postWishlist).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Offer 10" }));
    const add = screen.getByRole("button", { name: /Add 10 to wishlist/ });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    expect(await screen.findByText(/Could not save “Offer 0”/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select Offer 0" })).toBeChecked();
    expect(add).toBeEnabled();
    fireEvent.click(add);
    expect(await screen.findByText(/rate-limiting requests/)).toBeInTheDocument();
    expect(add).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "Select Offer 0" })).toBeChecked();
    expect(postWishlist).toHaveBeenCalledTimes(2);
  });

  it("retries loading, not adding, when a confirmed add is followed by a GET failure", async () => {
    await renderPage("/?q=game");
    const wishlist = within(await screen.findByRole("complementary"));
    await wishlist.findByText(/empty/);
    getWishlist
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(savedResponse(savedGame));
    const choice = await screen.findByRole("checkbox", { name: "Select First game" });
    fireEvent.click(choice);
    fireEvent.click(screen.getByRole("button", { name: /Add 1 to wishlist/ }));

    expect(await wishlist.findByText("Could not load your wishlist.")).toBeInTheDocument();
    expect(choice).not.toBeChecked();
    const reload = wishlist.getByRole("button", { name: "Reload wishlist" });
    await waitFor(() => expect(reload).toBeEnabled());
    fireEvent.click(reload);
    expect(await wishlist.findByText(savedGame.title)).toBeInTheDocument();
    expect(choice).toBeDisabled();
    expect(postWishlist).toHaveBeenCalledTimes(1);
  });

  it("preserves a failed target draft and keeps a listing after a failed removal", async () => {
    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    patchWishlist.mockResolvedValueOnce(new Response(null, { status: 500 }));
    deleteWishlist.mockResolvedValueOnce(new Response(null, { status: 500 }));
    await renderPage();
    const wishlist = within(await screen.findByRole("complementary"));
    const price = await wishlist.findByRole("textbox", { name: "Target price" });
    fireEvent.change(price, { target: { value: "0" } });
    const save = wishlist.getByRole("button", { name: "Save target" });
    fireEvent.click(save);
    expect(await wishlist.findByText(/Could not save your target/)).toBeInTheDocument();
    expect(price).toHaveValue("0");
    fireEvent.click(save);
    await waitFor(() => expect(save).toBeDisabled());
    expect(patchWishlist.mock.lastCall?.[1]?.body).toBe('{"targetPrice":0}');

    const remove = wishlist.getByRole("button", { name: "Remove First game" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    expect(await wishlist.findByText(/Could not remove this listing/)).toBeInTheDocument();
    expect(wishlist.getByText(savedGame.title)).toBeInTheDocument();
    fireEvent.click(remove);
    await waitFor(() => expect(wishlist.queryByText(savedGame.title)).not.toBeInTheDocument());
  });

  it("ignores a write finishing after the session switches accounts", async () => {
    const otherAccount: Account = { ...account, accountId: "456", email: "other@example.com" };
    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    let finishWrite: (response: Response) => void = () => {};
    postWishlist.mockReturnValue(
      new Promise((resolve) => {
        finishWrite = resolve;
      }),
    );
    const page = await renderPage("/?q=game");
    const client = page.options.context.queryClient;
    expect(await screen.findByText("in wishlist")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Second game" }));
    fireEvent.click(screen.getByRole("button", { name: /Add 1 to wishlist/ }));
    await waitFor(() => expect(postWishlist).toHaveBeenCalledTimes(1));

    getAccount.mockImplementation(async () => Response.json(otherAccount));
    getWishlist.mockImplementation(async () =>
      savedResponse({ ...savedGame, title: "Other account game", productId: "other" }),
    );
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(await screen.findByText("Other account game")).toBeInTheDocument();
    expect(client.getQueryData(["wishlist-items", account.accountId])).toBeUndefined();
    expect(postWishlist.mock.lastCall?.[0]?.signal?.aborted).toBe(true);
    await act(async () => finishWrite(addResponse()));
    expect(getWishlist).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("in wishlist")).not.toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Select Second game" })).toBeChecked();
  });

  it("does not clear a selection made after resubmitting a search during an add", async () => {
    let finishWrite: (response: Response) => void = () => {};
    postWishlist.mockReturnValue(
      new Promise((resolve) => {
        finishWrite = resolve;
      }),
    );
    const router = await renderPage("/?q=game");
    const choice = await screen.findByRole("checkbox", { name: "Select First game" });
    fireEvent.click(choice);
    const add = screen.getByRole("button", { name: /Add 1 to wishlist/ });
    await waitFor(() => expect(add).toBeEnabled());
    fireEvent.click(add);
    await waitFor(() => expect(postWishlist).toHaveBeenCalledTimes(1));

    fireEvent.click(screen.getByRole("button", { name: /Run search/ }));
    expect(choice).not.toBeChecked();
    fireEvent.click(choice);
    expect(choice).toBeChecked();

    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    await act(async () => finishWrite(addResponse()));
    expect(await screen.findByText("in wishlist")).toBeInTheDocument();
    expect(router.options.context.store.getState().searchUi.selectedIds).toEqual(["first"]);
  });

  it("searches selected stores and saves, edits, clears, and removes a listing through the API", async () => {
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
    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    fireEvent.click(screen.getByRole("button", { name: /Add 1 to wishlist/ }));
    const wishlist = within(screen.getByRole("complementary"));
    expect(await wishlist.findByText("First game")).toBeInTheDocument();
    expect(postWishlist.mock.lastCall?.[0]?.body).toBe(
      JSON.stringify({
        items: [{ storeId: "cheapshark:1", dealId: "first", region: "US" }],
      }),
    );
    expect(wishlist.getByRole("link", { name: "Open in store" })).toHaveAttribute(
      "href",
      savedGame.url,
    );
    const deal = screen.getByRole("checkbox", { name: "Select First game" });
    expect(deal).toBeDisabled();
    const target = wishlist.getByRole("textbox", { name: "Target price" });
    const save = wishlist.getByRole("button", { name: "Save target" });
    fireEvent.change(target, { target: { value: "10.001" } });
    fireEvent.click(save);
    expect(wishlist.getByRole("alert")).toHaveTextContent("at most two decimal places");
    expect(patchWishlist).not.toHaveBeenCalled();
    fireEvent.change(target, { target: { value: "10" } });
    expect(patchWishlist).not.toHaveBeenCalled();
    fireEvent.click(save);
    expect(await wishlist.findByText(/TARGET HIT/)).toBeInTheDocument();
    expect(patchWishlist.mock.lastCall?.[0].searchParams.get("productId")).toBe("1");
    expect(patchWishlist.mock.lastCall?.[1]?.body).toBe('{"targetPrice":10}');

    await waitFor(() => expect(target).toBeEnabled());
    fireEvent.change(target, { target: { value: "" } });
    fireEvent.click(save);
    await waitFor(() => expect(wishlist.queryByText(/TARGET HIT/)).not.toBeInTheDocument());
    expect(patchWishlist.mock.lastCall?.[1]?.body).toBe('{"targetPrice":null}');

    const remove = wishlist.getByRole("button", { name: "Remove First game" });
    await waitFor(() => expect(remove).toBeEnabled());
    fireEvent.click(remove);
    await waitFor(() => expect(wishlist.queryByText("First game")).not.toBeInTheDocument());
    expect(deleteWishlist.mock.lastCall?.[0].searchParams.get("productId")).toBe("1");
    expect(screen.getByRole("checkbox", { name: "Select First game" })).toBeEnabled();
    expect(deal).toHaveAttribute("aria-checked", "false");
  });

  it("ignores legacy wishlist entries and can still add when browser storage is blocked", async () => {
    localStorage.setItem("sowon-wishlist", JSON.stringify([{ ...deals[0], price: 10 }]));
    const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });
    const write = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage blocked", "SecurityError");
    });
    await renderPage("/?q=game");
    const wishlist = within(await screen.findByRole("complementary"));
    await wishlist.findByText(/empty/);
    expect(wishlist.queryByText("First game")).not.toBeInTheDocument();

    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    fireEvent.click(await screen.findByRole("checkbox", { name: "Select First game" }));
    fireEvent.click(screen.getByRole("button", { name: /add 1 to wishlist/i }));
    expect(await wishlist.findByText("First game")).toBeInTheDocument();
    expect(read).not.toHaveBeenCalledWith("sowon-wishlist");
    expect(write).not.toHaveBeenCalledWith("sowon-wishlist", expect.any(String));
  });
});
