export type AccountEmailLink = {
  flow: "verify-email" | "reset-password";
  token: string | null;
};

export const readAccountEmailLink = (
  pathname: string,
  hash: string,
): AccountEmailLink | undefined => {
  const path = pathname.replace(/\/$/, "");
  if (path !== "/verify-email" && path !== "/reset-password") return;

  const rawToken = new URLSearchParams(hash.slice(1)).get("token");
  const token = rawToken && /^[A-Za-z0-9_-]{43}$/.test(rawToken) ? rawToken : null;
  return { flow: path === "/verify-email" ? "verify-email" : "reset-password", token };
};
