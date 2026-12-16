import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/common/button/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/common/dialog/dialog";
import { useSessionActions } from "@/hooks/use-session";
import { AuthRequestError, confirmPasswordReset } from "@/lib/auth-api";
import { getNewPasswordError } from "@/lib/password-fields";
import { NewPasswordFields } from "@/components/account/new-password-fields/new-password-fields";

type PasswordResetConfirmDialogProps = {
  token: string | null;
  onDismiss: () => void;
  onRequestAnotherLink: () => void;
  onReset: () => void;
};

const resetMessage = (reason: unknown) => {
  const status = reason instanceof AuthRequestError ? reason.status : undefined;
  switch (status) {
    case 400:
    case 401:
      return "This password reset link is invalid, has expired, or has already been used.";
    case 429:
      return "Too many password reset attempts. Try again later.";
    default:
      return "Password reset is unavailable right now. Please try again.";
  }
};

export const PasswordResetConfirmDialog = ({
  token,
  onDismiss,
  onRequestAnotherLink,
  onReset,
}: PasswordResetConfirmDialogProps) => {
  const { refreshSession } = useSessionActions();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!token || pending) return;
    const formData = new FormData(event.currentTarget);
    const password = String(formData.get("password") ?? "");
    const passwordError = getNewPasswordError(password, formData.get("repeatPassword"));
    if (passwordError) {
      setError(passwordError);
      return;
    }

    setPending(true);
    setError(undefined);
    try {
      await confirmPasswordReset(token, password);
      refreshSession();
      onReset();
    } catch (reason) {
      setError(resetMessage(reason));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onDismiss()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-lg">
        <DialogHeader>
          <DialogTitle>Set a new password</DialogTitle>
          <DialogDescription>
            {token
              ? "Choose a new password for your account."
              : "This password reset link is invalid."}
          </DialogDescription>
        </DialogHeader>
        {token && (
          <form className="grid gap-3" onSubmit={onSubmit}>
            <NewPasswordFields idPrefix="reset" label="New password" readOnly={pending} />
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <Button type="submit" className="btn-neon justify-self-start" disabled={pending}>
              {pending ? "Updating password…" : "Update password"}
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
          Request another reset email
        </Button>
      </DialogContent>
    </Dialog>
  );
};
