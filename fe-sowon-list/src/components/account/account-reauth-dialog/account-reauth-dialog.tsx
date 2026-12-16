import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/common/button/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/common/dialog/dialog";
import { Input } from "@/components/common/input/input";
import { Label } from "@/components/common/label/label";
import { useSessionActions } from "@/hooks/use-session";
import { AuthRequestError, signIn, type Account } from "@/lib/auth-api";
import { rememberGoogleDeletion } from "@/lib/google-deletion-intent";
import { PASSWORD_MAX_LENGTH } from "@/lib/password-fields";
import { GoogleSignInButton } from "@/components/account/google-sign-in-button/google-sign-in-button";

type AccountReauthDialogProps = {
  account: Account;
  onCancel: () => void;
  onVerified: () => void;
  onAccountChanged: () => void;
};

const reauthMessage = (reason: unknown) => {
  const status = reason instanceof AuthRequestError ? reason.status : undefined;
  switch (status) {
    case 400:
    case 401:
      return "Could not sign in with that password.";
    case 429:
      return "Too many sign-in attempts. Try again later.";
    default:
      return "Could not sign in again. Please try again.";
  }
};

export const AccountReauthDialog = ({
  account,
  onCancel,
  onVerified,
  onAccountChanged,
}: AccountReauthDialogProps) => {
  const { setAccount } = useSessionActions();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const submitPassword = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");
    setPending(true);
    setError(undefined);
    try {
      const signedIn = await signIn(account.email, password);
      await setAccount(signedIn);
      if (signedIn.accountId === account.accountId) onVerified();
      else onAccountChanged();
    } catch (reason) {
      setError(reauthMessage(reason));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !pending && onCancel()}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-lg">
        <DialogHeader>
          <DialogTitle>Sign in again</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            Sign in again as {account.email} before deleting this account. You’ll be asked to
            confirm deletion afterward.
          </DialogDescription>
        </DialogHeader>
        {account.signInMethod === "google" ? (
          <GoogleSignInButton onStart={() => rememberGoogleDeletion(account.accountId)} />
        ) : (
          <form className="grid gap-3" onSubmit={submitPassword}>
            <div className="grid gap-2">
              <Label htmlFor="account-reauth-password">Password</Label>
              <Input
                id="account-reauth-password"
                name="password"
                type="password"
                autoComplete="current-password"
                maxLength={PASSWORD_MAX_LENGTH}
                required
                readOnly={pending}
              />
            </div>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" className="btn-neon justify-self-start" disabled={pending}>
              {pending ? "Signing in…" : "Sign in again"}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
};
