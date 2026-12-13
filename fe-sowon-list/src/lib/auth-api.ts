import { z } from "zod";

const accountSchema = z.object({ email: z.string() });
const csrfSchema = z.object({ headerName: z.string(), token: z.string() });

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

export class SignInError extends Error {
  constructor(readonly status: number) {
    super("Sign-in request failed.");
  }
}

export const signIn = async (email: string, password: string): Promise<Account> => {
  const csrfResponse = await fetch("/api/auth/csrf", authReadOptions);
  if (!csrfResponse.ok) throw new Error("Could not start sign-in.");
  const { headerName, token } = csrfSchema.parse(await csrfResponse.json());

  const response = await fetch("/api/auth/login", {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      [headerName]: token,
    },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) throw new SignInError(response.status);
  return accountSchema.parse(await response.json());
};
