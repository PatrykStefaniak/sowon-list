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
import { AuthRequestError, verifyEmail } from "@/lib/auth-api";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/password-fields";

type VerifyEmailDialogProps = {
  token: string | null;
  onDismiss: () => void;
  onRequestAnotherLink: () => void;
};

const verificationMessage = (error: unknown) => {
  const status = error instanceof AuthRequestError ? error.status : undefined;
  switch (status) {
    case 400:
    case 401:
      return "Could not confirm your email. The link or password may be incorrect, or the link may have expired or already been used.";
    case 429:
      return "Too many confirmation attempts. Try again later.";
    default:
      return "Email confirmation is unavailable right now. Please try again.";
  }
};

export const VerifyEmailDialog = ({
  token,
  onDismiss,
  onRequestAnotherLink,
}: VerifyEmailDialogProps) => {
  const { setAccount } = useSessionActions();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || pending) return;
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");
    setPending(true);
    setError(undefined);
    try {
      await setAccount(await verifyEmail(token, password));
      onDismiss();
    } catch (reason) {
      setError(verificationMessage(reason));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onDismiss()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-lg">
        <DialogHeader>
          <DialogTitle>Confirm your email</DialogTitle>
          <DialogDescription>
            {token
              ? "Enter the password you chose when registering."
              : "This confirmation link is invalid."}
          </DialogDescription>
        </DialogHeader>
        {token && (
          <form className="grid gap-3" onSubmit={onSubmit}>
            <div className="grid gap-2">
              <Label htmlFor="verify-email-password">Password</Label>
              <Input
                id="verify-email-password"
                type="password"
                name="password"
                autoComplete="current-password"
                minLength={PASSWORD_MIN_LENGTH}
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
              {pending ? "Confirming…" : "Confirm and sign in"}
            </Button>
          </form>
        )}
        <Button
          type="button"
          variant="ghost"
          className="justify-self-start"
          disabled={pending}
          onClick={onRequestAnotherLink}
        >
          Request another confirmation email
        </Button>
      </DialogContent>
    </Dialog>
  );
};
