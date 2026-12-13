import { z } from "zod";

const accountSchema = z.object({ email: z.string() });
const csrfSchema = z.object({ headerName: z.string(), token: z.string() });
const emailRequestSchema = z.object({ resendAfterSeconds: z.int().nonnegative() });

export type Account = z.infer<typeof accountSchema>;

const authReadOptions = {
  cache: "no-store",
  headers: { Accept: "application/json" },
} satisfies RequestInit;

export const getCurrentAccount = async (signal: AbortSignal): Promise<Account | null> => {
  const response = await fetch("/api/auth/me", { ...authReadOptions, signal });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Session check failed.");
  return accountSchema.parse(await response.json());
};

export class AuthRequestError extends Error {
  constructor(readonly status: number) {
    super("Account request failed.");
  }
}

const postAuth = async (path: string, body: Record<string, string>): Promise<unknown> => {
  const csrfResponse = await fetch("/api/auth/csrf", authReadOptions);
  if (!csrfResponse.ok) throw new Error("Could not get a CSRF token.");
  const { headerName, token } = csrfSchema.parse(await csrfResponse.json());

  const response = await fetch(`/api/auth/${path}`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      [headerName]: token,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new AuthRequestError(response.status);
  return response.json();
};

export const signIn = async (email: string, password: string) =>
  accountSchema.parse(await postAuth("login", { email, password }));

export const register = async (email: string, password: string) =>
  emailRequestSchema.parse(await postAuth("register", { email, password }));

export const resendVerificationEmail = async (email: string) =>
  emailRequestSchema.parse(await postAuth("verification/resend", { email }));

export const verifyEmail = async (token: string, password: string) =>
  accountSchema.parse(await postAuth("verify-email", { token, password }));
