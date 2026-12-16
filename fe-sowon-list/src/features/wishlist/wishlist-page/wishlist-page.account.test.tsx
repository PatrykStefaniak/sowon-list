import { focusManager } from "@tanstack/react-query";
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { Account } from "@/lib/auth-api";
import { account, savedGame, savedResponse } from "@/test/fixtures";
import {
  getAccount,
  postLogin,
  postLogout,
  deleteUser,
  getWishlist,
  postWishlist,
  deleteWishlist,
} from "@/test/mock-api";
import { renderPage } from "@/test/render-page";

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
    const page = await renderPage();
    const client = page.options.context.queryClient;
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
      const page = await renderPage();
      const client = page.options.context.queryClient;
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
