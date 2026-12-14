import { focusManager, type QueryClient } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Account } from "@/lib/auth-api";
import type { Deal } from "@/lib/deals-api";
import type { CatalogSnapshot } from "@/lib/store-catalog";
import type { WishlistItem } from "@/lib/wishlist-api";
import { getRouter } from "@/router";

const getStores = vi.fn<() => Promise<Response>>();
const searchDeals = vi.fn<(url: URL) => Promise<Response>>();
const getAccount = vi.fn<() => Promise<Response>>();
const postLogin = vi.fn<(options?: RequestInit) => Promise<Response>>();
const postRegister = vi.fn<(options?: RequestInit) => Promise<Response>>();
const postResend = vi.fn<(options?: RequestInit) => Promise<Response>>();
const postVerify = vi.fn<(options?: RequestInit) => Promise<Response>>();
const postResetRequest = vi.fn<(options?: RequestInit) => Promise<Response>>();
const postResetConfirm = vi.fn<(options?: RequestInit) => Promise<Response>>();
const postLogout = vi.fn<(options?: RequestInit) => Promise<Response>>();
const deleteUser = vi.fn<(options?: RequestInit) => Promise<Response>>();
const getWishlist = vi.fn<() => Promise<Response>>();
const postWishlist = vi.fn<(options?: RequestInit) => Promise<Response>>();
const patchWishlist = vi.fn<(url: URL, options?: RequestInit) => Promise<Response>>();
const deleteWishlist = vi.fn<(url: URL, options?: RequestInit) => Promise<Response>>();
const account: Account = {
  email: "player@example.com",
  accountId: "123",
  signInMethod: "password",
};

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

const savedGame: WishlistItem = {
  storeId: "cheapshark:1",
  productId: "1",
  region: "US",
  title: "First game",
  storeName: "Steam",
  coverUrl: null,
  url: "https://www.cheapshark.com/redirect?dealID=first%3D",
  currency: "USD",
  currentPrice: 10,
  targetPrice: null,
  isAvailable: true,
  addedAt: "2026-12-13T19:00:00Z",
  lastCheckedAt: "2026-12-13T18:59:58Z",
};

const savedResponse = (...items: WishlistItem[]) => Response.json({ items });
const addResponse = () =>
  Response.json(
    {
      items: [
        {
          status: "added",
          storeId: savedGame.storeId,
          productId: savedGame.productId,
          region: savedGame.region,
          title: savedGame.title,
          currency: savedGame.currency,
          url: savedGame.url,
          currentPrice: savedGame.currentPrice,
          targetPrice: savedGame.targetPrice,
          addedAt: savedGame.addedAt,
        },
      ],
    },
    { status: 201 },
  );

const storeResponse = ({ usCatalogStatus, ...catalog }: CatalogSnapshot) =>
  Response.json(catalog, {
    headers: usCatalogStatus ? { "CheapShark-Catalog-Status": usCatalogStatus } : {},
  });

let client: QueryClient;
const renderPage = async (location = "/") => {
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
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  getAccount.mockReset().mockImplementation(async () => Response.json(account));
  postLogin.mockReset().mockImplementation(async () => Response.json(account));
  postRegister
    .mockReset()
    .mockImplementation(async () => Response.json({ resendAfterSeconds: 2 }, { status: 202 }));
  postResend
    .mockReset()
    .mockImplementation(async () => Response.json({ resendAfterSeconds: 300 }, { status: 202 }));
  postVerify.mockReset().mockImplementation(async () => Response.json(account, { status: 201 }));
  postResetRequest
    .mockReset()
    .mockImplementation(async () => Response.json({ resendAfterSeconds: 2 }, { status: 202 }));
  postResetConfirm.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  postLogout.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  deleteUser.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  getWishlist.mockReset().mockImplementation(async () => savedResponse());
  postWishlist.mockReset().mockImplementation(async () => addResponse());
  patchWishlist.mockReset().mockImplementation(async (_url, options) => {
    const body = JSON.parse(String(options?.body)) as { targetPrice: number | null };
    return Response.json({ ...savedGame, targetPrice: body.targetPrice });
  });
  deleteWishlist.mockReset().mockImplementation(async () => new Response(null, { status: 204 }));
  getStores.mockReset().mockImplementation(async () => storeResponse(stores));
  searchDeals.mockReset().mockImplementation(async () =>
    Response.json({
      deals,
      unsearchedStores: [],
    }),
  );
  vi.stubGlobal("fetch", async (path: string, options?: RequestInit) => {
    if (path === "/api/auth/me") return getAccount();
    if (path === "/api/auth/csrf") {
      return Response.json({ headerName: "X-Test-Csrf", token: "session-csrf" });
    }
    if (path === "/api/auth/login") return postLogin(options);
    if (path === "/api/auth/logout") return postLogout(options);
    if (path === "/api/users/me") return deleteUser(options);
    if (path === "/api/auth/register") return postRegister(options);
    if (path === "/api/auth/verification/resend") return postResend(options);
    if (path === "/api/auth/verify-email") return postVerify(options);
    if (path === "/api/auth/password-reset/request") return postResetRequest(options);
    if (path === "/api/auth/password-reset/confirm") return postResetConfirm(options);
    if (path === "/api/stores") return getStores();
    if (path === "/api/wishlist/items" && options?.method === "POST") return postWishlist(options);
    if (path === "/api/wishlist/items") {
      await Promise.resolve();
      options?.signal?.throwIfAborted();
      return getWishlist();
    }
    if (path.startsWith("/api/wishlist/items?")) {
      const url = new URL(path, "http://localhost");
      if (options?.method === "PATCH") return patchWishlist(url, options);
      if (options?.method === "DELETE") return deleteWishlist(url, options);
    }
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
  focusManager.setFocused(undefined);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Account access", () => {
  it("offers Google sign-in via browser navigation without a provider check", async () => {
    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    await renderPage();

    expect(await screen.findByRole("link", { name: "Continue with Google" })).toHaveAttribute(
      "href",
      "/api/auth/oauth2/google",
    );
    expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(postLogin).not.toHaveBeenCalled();
  });

  it("shows a Google return error without losing other URL fields or blocking password sign-in", async () => {
    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    const router = await renderPage("/?googleSignIn=failed&q=game");
    expect(await screen.findByRole("alert")).toHaveTextContent("Google sign-in didn’t complete.");
    expect(router.history.location.search).toBe("?q=game");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Continue with Google" })).toBeVisible();
  });

  it("keeps the saved wishlist hidden until login and explains why guests cannot add deals", async () => {
    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    postLogin.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await renderPage("/?q=game");

    const email = await screen.findByRole("textbox", { name: "Email" });
    expect(await screen.findByText("First game")).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.queryByText("in wishlist")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Second game" }));
    const add = screen.getByRole("button", { name: /add to wishlist/i });
    expect(add).toBeDisabled();
    await act(async () => add.parentElement?.focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Sign in to add items to your wishlist.",
    );
    fireEvent.click(add);
    expect(getWishlist).not.toHaveBeenCalled();
    expect(postWishlist).not.toHaveBeenCalled();

    const password = " a password with spaces ";
    fireEvent.change(email, { target: { value: account.email } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: password } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not sign in with that email and password.",
    );
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText(account.email)).toBeInTheDocument();
    expect(postLogin).toHaveBeenLastCalledWith({
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Test-Csrf": "session-csrf",
      },
      body: JSON.stringify({ email: account.email, password }),
    });
    expect(
      await within(screen.getByRole("complementary")).findByText("First game"),
    ).toBeInTheDocument();
    expect(screen.getByText("in wishlist")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add 1 to wishlist/i })).toBeEnabled();
    expect(getWishlist).toHaveBeenCalledTimes(1);
  });

  it("retries an unavailable session check and hides the wishlist if the session expires", async () => {
    let finishSessionCheck: (response: Response) => void = () => {};
    const sessionCheck = new Promise<Response>((resolve) => {
      finishSessionCheck = resolve;
    });
    getAccount.mockReturnValue(sessionCheck);
    await renderPage();

    expect(screen.getByText("Checking your session…")).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add to wishlist/i })).toBeDisabled();
    await act(async () => finishSessionCheck(new Response(null, { status: 503 })));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not check your session.");
    expect(screen.queryByRole("button", { name: "Sign in" })).not.toBeInTheDocument();

    getAccount.mockImplementation(async () => Response.json(account));
    fireEvent.click(screen.getByRole("button", { name: "Retry session check" }));
    expect(await screen.findByRole("complementary")).toBeInTheDocument();

    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    await act(async () => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });
});

describe("Account management", () => {
  const openSettings = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "Manage account" }));
    return within(await screen.findByRole("dialog", { name: "Manage account" }));
  };

  const openDelete = async () => {
    const settings = await openSettings();
    fireEvent.click(settings.getByRole("button", { name: "Delete account" }));
    return within(await screen.findByRole("alertdialog", { name: "Delete account?" }));
  };

  it("logs out with CSRF and drops the account's cached wishlist without deleting items", async () => {
    getWishlist.mockImplementation(async () => savedResponse(savedGame));
    await renderPage();
    await screen.findByText(savedGame.title);
    const settings = await openSettings();
    expect(settings.getByRole("switch", { name: "Notifications" })).toBeDisabled();
    fireEvent.click(settings.getByRole("button", { name: "Log out" }));

    expect(await screen.findByRole("button", { name: "Sign in" })).toBeVisible();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    expect(postLogout).toHaveBeenLastCalledWith({
      method: "POST",
      headers: { Accept: "application/json", "X-Test-Csrf": "session-csrf" },
    });
    expect(client.getQueryData(["wishlist-items", account.accountId])).toBeUndefined();
    expect(deleteWishlist).not.toHaveBeenCalled();
  });

  it("requires a fresh password sign-in and a second confirmation before deletion", async () => {
    deleteUser.mockResolvedValueOnce(
      Response.json({ code: "reauthentication_required" }, { status: 403 }),
    );
    postLogin.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await renderPage();
    const confirmation = await openDelete();
    expect(confirmation.getByText(new RegExp(account.email))).toBeVisible();
    expect(deleteUser).not.toHaveBeenCalled();
    fireEvent.click(confirmation.getByRole("button", { name: "Permanently delete account" }));
    const reauth = within(await screen.findByRole("dialog", { name: "Sign in again" }));
    const password = " the original password ";
    fireEvent.change(reauth.getByLabelText("Password"), { target: { value: password } });
    const signInAgain = reauth.getByRole("button", { name: "Sign in again" });
    fireEvent.click(signInAgain);
    expect(await reauth.findByRole("alert")).toHaveTextContent(
      "Could not sign in with that password.",
    );
    fireEvent.click(signInAgain);
    const secondConfirmation = within(
      await screen.findByRole("alertdialog", { name: "Delete account?" }),
    );
    expect(deleteUser).toHaveBeenCalledTimes(1);
    expect(postLogin).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: JSON.stringify({ email: account.email, password }) }),
    );
    fireEvent.click(secondConfirmation.getByRole("button", { name: "Permanently delete account" }));

    expect(await screen.findByText("Account deleted.")).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(deleteUser).toHaveBeenLastCalledWith({
      method: "DELETE",
      headers: {
        Accept: "application/json",
        "X-Expected-Account": account.accountId,
        "X-Test-Csrf": "session-csrf",
      },
    });
  });

  it("keeps a plain CSRF failure on the confirmation dialog", async () => {
    deleteUser.mockResolvedValueOnce(new Response(null, { status: 403 }));
    await renderPage();
    const confirmation = await openDelete();
    fireEvent.click(confirmation.getByRole("button", { name: "Permanently delete account" }));
    expect(await confirmation.findByRole("alert")).toHaveTextContent(
      "Could not verify this request.",
    );
    expect(screen.queryByRole("dialog", { name: "Sign in again" })).not.toBeInTheDocument();
  });

  it.each([true, false])(
    "resumes Google deletion only for the same account (same account: %s)",
    async (sameAccount) => {
      const googleAccount: Account = { ...account, signInMethod: "google" };
      getAccount.mockImplementation(async () => Response.json(googleAccount));
      deleteUser.mockResolvedValueOnce(
        Response.json({ code: "reauthentication_required" }, { status: 403 }),
      );
      await renderPage();
      const confirmation = await openDelete();
      fireEvent.click(confirmation.getByRole("button", { name: "Permanently delete account" }));
      const reauth = within(await screen.findByRole("dialog", { name: "Sign in again" }));
      expect(reauth.queryByLabelText("Password")).not.toBeInTheDocument();
      const link = reauth.getByRole("link", { name: "Continue with Google" });
      expect(link).toHaveAttribute("href", "/api/auth/oauth2/google");
      link.addEventListener("click", (event) => event.preventDefault(), { once: true });
      fireEvent.click(link);

      cleanup();
      client.clear();
      if (!sameAccount) {
        getAccount.mockImplementation(async () =>
          Response.json({ ...googleAccount, accountId: "456", email: "different@example.com" }),
        );
      }
      const router = await renderPage("/?googleSignIn=success");
      expect(router.history.location.href).toBe("/");
      if (sameAccount) {
        const resumed = within(await screen.findByRole("alertdialog", { name: "Delete account?" }));
        expect(deleteUser).toHaveBeenCalledTimes(1);
        fireEvent.click(resumed.getByRole("button", { name: "Permanently delete account" }));
        expect(await screen.findByText("Account deleted.")).toBeVisible();
        expect(deleteUser).toHaveBeenCalledTimes(2);
      } else {
        expect(await screen.findByRole("alert")).toHaveTextContent("No account was deleted.");
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
        expect(deleteUser).toHaveBeenCalledTimes(1);
      }
    },
  );
});

describe("Registration and email verification", () => {
  it("registers matching passwords and resends only after the server’s cooldown", async () => {
    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    await renderPage();
    const trigger = await screen.findByRole("button", { name: "Register" });
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    fireEvent.click(trigger);
    const dialog = within(screen.getByRole("dialog", { name: "Register" }));
    const password = " a registration password ";
    const repeat = dialog.getByLabelText("Repeat password");
    const submit = dialog.getByRole("button", { name: "Register" });
    fireEvent.change(dialog.getByRole("textbox", { name: "Email" }), {
      target: { value: account.email },
    });
    fireEvent.change(dialog.getByLabelText("Password", { exact: true }), {
      target: { value: password },
    });
    fireEvent.change(repeat, { target: { value: "not the same password" } });
    fireEvent.click(submit);
    expect(dialog.getByRole("alert")).toHaveTextContent("The passwords don’t match.");
    expect(postRegister).not.toHaveBeenCalled();

    fireEvent.change(repeat, { target: { value: password } });
    fireEvent.click(submit);
    const receipt = within(await screen.findByRole("dialog", { name: "Check your inbox" }));
    expect(postRegister).toHaveBeenLastCalledWith({
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Test-Csrf": "session-csrf",
      },
      body: JSON.stringify({ email: account.email, password }),
    });
    expect(receipt.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(receipt.getByRole("status")).toHaveTextContent(/check your inbox/i);
    const resend = receipt.getByRole("button", { name: "Resend confirmation email" });
    expect(resend).toBeDisabled();
    expect(receipt.getByRole("timer")).toHaveTextContent("2s");
    fireEvent.click(resend);
    expect(postResend).not.toHaveBeenCalled();

    fireEvent.click(receipt.getByRole("button", { name: "Close" }));
    await act(async () => vi.advanceTimersByTime(1000));
    fireEvent.click(trigger);
    const reopened = within(await screen.findByRole("dialog", { name: "Check your inbox" }));
    expect(reopened.getByRole("timer")).toHaveTextContent("1s");
    await act(async () => vi.advanceTimersByTime(1000));
    const enabledResend = reopened.getByRole("button", { name: "Resend confirmation email" });
    expect(enabledResend).toBeEnabled();
    fireEvent.click(enabledResend);
    await waitFor(() => expect(reopened.getByRole("timer")).toHaveTextContent("5m 0s"));
    expect(postResend).toHaveBeenLastCalledWith(
      expect.objectContaining({ body: JSON.stringify({ email: account.email }) }),
    );
    fireEvent.click(reopened.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("opens a scrubbed verification link without a request, then signs in on confirmation", async () => {
    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    postVerify.mockResolvedValueOnce(new Response(null, { status: 401 }));
    const token = "a".repeat(43);
    const router = await renderPage(`/verify-email#token=${token}`);
    const dialog = within(await screen.findByRole("dialog", { name: "Confirm your email" }));
    expect(router.history.location.href).toBe("/");
    expect(postVerify).not.toHaveBeenCalled();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    const password = " original password ";
    fireEvent.change(dialog.getByLabelText("Password"), { target: { value: password } });
    const submit = dialog.getByRole("button", { name: "Confirm and sign in" });

    fireEvent.click(submit);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Could not confirm your email.");
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
    fireEvent.click(submit);
    expect(await screen.findByText(account.email)).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("complementary")).toBeInTheDocument();
    expect(postVerify).toHaveBeenLastCalledWith({
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Test-Csrf": "session-csrf",
      },
      body: JSON.stringify({ token, password }),
    });
  });

  it("lets a user request a replacement for a malformed link without registering again", async () => {
    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    await renderPage("/verify-email#token=incomplete");
    const invalid = within(await screen.findByRole("dialog", { name: "Confirm your email" }));
    expect(invalid.getByText("This confirmation link is invalid.")).toBeVisible();
    expect(invalid.queryByLabelText("Password")).not.toBeInTheDocument();
    fireEvent.click(invalid.getByRole("button", { name: "Request another confirmation email" }));
    const resend = within(await screen.findByRole("dialog", { name: "Resend confirmation email" }));
    fireEvent.change(resend.getByRole("textbox", { name: "Email" }), {
      target: { value: account.email },
    });
    fireEvent.click(resend.getByRole("button", { name: "Resend confirmation email" }));
    expect(await screen.findByRole("dialog", { name: "Check your inbox" })).toBeVisible();
    expect(postResend).toHaveBeenCalledWith(
      expect.objectContaining({ body: JSON.stringify({ email: account.email }) }),
    );
    expect(postRegister).not.toHaveBeenCalled();
    expect(postVerify).not.toHaveBeenCalled();
  });
});

describe("Password recovery", () => {
  it("prefills the email from sign-in and resends after the server’s cooldown", async () => {
    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    await renderPage();
    const email = await screen.findByRole("textbox", { name: "Email" });
    fireEvent.change(email, { target: { value: account.email } });
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    const forgotPassword = screen.getByRole("button", { name: "Forgot your password?" });
    fireEvent.click(forgotPassword);
    const request = within(screen.getByRole("dialog", { name: "Reset your password" }));
    expect(request.getByRole("textbox", { name: "Email" })).toHaveValue(account.email);
    fireEvent.click(request.getByRole("button", { name: "Send reset email" }));
    const receipt = within(await screen.findByRole("dialog", { name: "Check your inbox" }));
    expect(receipt.getByRole("status")).toHaveTextContent(/password reset link/i);
    const resend = receipt.getByRole("button", { name: "Resend reset email" });
    expect(resend).toBeDisabled();
    expect(receipt.getByRole("timer")).toHaveTextContent("2s");
    fireEvent.click(resend);
    expect(postResetRequest).toHaveBeenCalledTimes(1);

    fireEvent.click(receipt.getByRole("button", { name: "Close" }));
    await act(async () => vi.advanceTimersByTime(1000));
    fireEvent.click(forgotPassword);
    const reopened = within(await screen.findByRole("dialog", { name: "Check your inbox" }));
    expect(reopened.getByRole("timer")).toHaveTextContent("1s");
    await act(async () => vi.advanceTimersByTime(1000));
    postResetRequest.mockResolvedValueOnce(
      Response.json({ resendAfterSeconds: 300 }, { status: 202 }),
    );
    fireEvent.click(reopened.getByRole("button", { name: "Resend reset email" }));
    await waitFor(() => expect(reopened.getByRole("timer")).toHaveTextContent("5m 0s"));
    expect(postResetRequest).toHaveBeenCalledTimes(2);
    expect(postResetRequest).toHaveBeenLastCalledWith({
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Test-Csrf": "session-csrf",
      },
      body: JSON.stringify({ email: account.email }),
    });
  });

  it.each([false, true])(
    "updates the password without signing in (initially signed in: %s)",
    async (signedIn) => {
      getAccount.mockImplementation(async () =>
        signedIn ? Response.json(account) : new Response(null, { status: 401 }),
      );
      postResetConfirm.mockImplementation(async () => {
        getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
        return new Response(null, { status: 204 });
      });
      const token = "b".repeat(43);
      const router = await renderPage(`/reset-password#token=${token}`);
      const dialog = within(await screen.findByRole("dialog", { name: "Set a new password" }));
      if (signedIn) {
        expect(await screen.findByText(account.email)).toBeInTheDocument();
        expect(screen.getByRole("complementary", { hidden: true })).toBeInTheDocument();
      }
      expect(router.history.location.href).toBe("/");
      expect(postResetConfirm).not.toHaveBeenCalled();

      const password = " a new password with spaces ";
      const repeat = dialog.getByLabelText("Repeat password");
      fireEvent.change(dialog.getByLabelText("New password"), { target: { value: password } });
      fireEvent.change(repeat, { target: { value: "not the same password" } });
      const submit = dialog.getByRole("button", { name: "Update password" });
      fireEvent.click(submit);
      expect(dialog.getByRole("alert")).toHaveTextContent("The passwords don’t match.");
      expect(postResetConfirm).not.toHaveBeenCalled();

      fireEvent.change(repeat, { target: { value: password } });
      fireEvent.click(submit);
      expect(
        await screen.findByText("Password updated. Sign in with your new password."),
      ).toBeVisible();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Sign in" })).toBeVisible();
      expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
      expect(postLogin).not.toHaveBeenCalled();
      expect(postResetConfirm).toHaveBeenLastCalledWith({
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          "X-Test-Csrf": "session-csrf",
        },
        body: JSON.stringify({ token, newPassword: password }),
      });
    },
  );

  it("offers a new reset email if the server rejects an expired link", async () => {
    getAccount.mockImplementation(async () => new Response(null, { status: 401 }));
    postResetConfirm.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await renderPage(`/reset-password#token=${"c".repeat(43)}`);
    const dialog = within(await screen.findByRole("dialog", { name: "Set a new password" }));
    for (const label of ["New password", "Repeat password"]) {
      fireEvent.change(dialog.getByLabelText(label), { target: { value: "another password" } });
    }
    fireEvent.click(dialog.getByRole("button", { name: "Update password" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("has expired");
    fireEvent.click(dialog.getByRole("button", { name: "Request another reset email" }));
    const request = within(await screen.findByRole("dialog", { name: "Reset your password" }));
    expect(request.getByRole("textbox", { name: "Email" })).toHaveValue("");
  });
});

describe("Page sections", () => {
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
    await renderPage("/?q=game");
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
