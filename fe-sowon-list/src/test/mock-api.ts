import { expect, vi } from "vitest";
import {
  account,
  addResponse,
  deals,
  savedGame,
  savedResponse,
  storeResponse,
  stores,
} from "./fixtures";

export const getStores = vi.fn<() => Promise<Response>>();
export const searchDeals = vi.fn<(url: URL) => Promise<Response>>();
export const getAccount = vi.fn<() => Promise<Response>>();
export const postLogin = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const postRegister = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const postResend = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const postVerify = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const postResetRequest = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const postResetConfirm = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const postLogout = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const deleteUser = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const getWishlist = vi.fn<() => Promise<Response>>();
export const postWishlist = vi.fn<(options?: RequestInit) => Promise<Response>>();
export const patchWishlist = vi.fn<(url: URL, options?: RequestInit) => Promise<Response>>();
export const deleteWishlist = vi.fn<(url: URL, options?: RequestInit) => Promise<Response>>();

export const expectSearch = (title: string, storeIds: string[], region = "US") => {
  const url = searchDeals.mock.lastCall?.[0];
  expect(url?.searchParams.get("title")).toBe(title);
  expect(url?.searchParams.get("region")).toBe(region);
  expect(url?.searchParams.getAll("storeIds")).toEqual(storeIds);
  expect(url?.searchParams.has("maxPrice")).toBe(false);
};

export const mockApi = () => {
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
};
