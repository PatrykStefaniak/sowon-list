import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { account } from "@/test/fixtures";
import {
  getAccount,
  postLogin,
  postRegister,
  postResend,
  postVerify,
  postResetRequest,
  postResetConfirm,
} from "@/test/mock-api";
import { renderPage } from "@/test/render-page";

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
