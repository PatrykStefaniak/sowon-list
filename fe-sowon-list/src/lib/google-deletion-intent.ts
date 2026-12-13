const key = "sowon-google-delete-account";

export const rememberGoogleDeletion = (accountId: string) => {
  try {
    window.sessionStorage.setItem(key, accountId);
  } catch {
    // Google sign-in can still continue; the user can reopen account settings afterward.
  }
};

export const takeGoogleDeletion = (signedInWithGoogle: boolean): string | undefined => {
  try {
    const accountId = signedInWithGoogle ? window.sessionStorage.getItem(key) : null;
    window.sessionStorage.removeItem(key);
    return accountId ?? undefined;
  } catch {
    return undefined;
  }
};
