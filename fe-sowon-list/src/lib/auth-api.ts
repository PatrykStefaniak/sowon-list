import { z } from "zod";

const accountSchema = z.object({
  email: z.string(),
  accountId: z.string(),
  signInMethod: z.enum(["password", "google"]),
});
const csrfSchema = z.object({ headerName: z.string(), token: z.string() });
const emailRequestSchema = z.object({ resendAfterSeconds: z.int().nonnegative() });
const authErrorSchema = z.object({ code: z.string() });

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
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super("Account request failed.");
  }
}

const requestWithCsrf = async (
  path: string,
  options: RequestInit & { headers?: Record<string, string> },
) => {
  const csrfResponse = await fetch("/api/auth/csrf", authReadOptions);
  if (!csrfResponse.ok) throw new Error("Could not get a CSRF token.");
  const { headerName, token } = csrfSchema.parse(await csrfResponse.json());

  return fetch(path, {
    ...options,
    headers: {
      Accept: "application/json",
      ...options.headers,
      [headerName]: token,
    },
  });
};

const postAuth = async (path: string, body?: Record<string, string>) => {
  const response = await requestWithCsrf(`/api/auth/${path}`, {
    method: "POST",
    ...(body && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new AuthRequestError(response.status);
  return response;
};

const postAuthJson = async (path: string, body: Record<string, string>): Promise<unknown> =>
  (await postAuth(path, body)).json();

export const signIn = async (email: string, password: string) =>
  accountSchema.parse(await postAuthJson("login", { email, password }));

export const register = async (email: string, password: string) =>
  emailRequestSchema.parse(await postAuthJson("register", { email, password }));

export const resendVerificationEmail = async (email: string) =>
  emailRequestSchema.parse(await postAuthJson("verification/resend", { email }));

export const verifyEmail = async (token: string, password: string) =>
  accountSchema.parse(await postAuthJson("verify-email", { token, password }));

export const requestPasswordReset = async (email: string) =>
  emailRequestSchema.parse(await postAuthJson("password-reset/request", { email }));

export const confirmPasswordReset = async (token: string, newPassword: string): Promise<void> => {
  await postAuth("password-reset/confirm", { token, newPassword });
};

export const logOut = async (): Promise<void> => {
  await postAuth("logout");
};

export const deleteAccount = async (accountId: string): Promise<void> => {
  const response = await requestWithCsrf("/api/users/me", {
    method: "DELETE",
    headers: { "X-Expected-Account": accountId },
  });
  if (response.ok) return;

  const body: unknown =
    response.status === 403 || response.status === 409
      ? await response.json().catch(() => undefined)
      : undefined;
  const parsed = authErrorSchema.safeParse(body);
  throw new AuthRequestError(response.status, parsed.data?.code);
};
