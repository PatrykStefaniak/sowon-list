import { z } from "zod";

const csrfSchema = z.object({ headerName: z.string(), token: z.string() });

export const requestWithCsrf = async (
  path: string,
  options: RequestInit & { headers?: Record<string, string> },
) => {
  const csrfResponse = await fetch("/api/auth/csrf", {
    cache: "no-store",
    headers: { Accept: "application/json" },
    ...(options.signal && { signal: options.signal }),
  });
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
