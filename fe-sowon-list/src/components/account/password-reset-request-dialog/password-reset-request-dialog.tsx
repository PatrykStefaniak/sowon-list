import { useState, type ReactNode, type SubmitEvent } from "react";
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
import { AuthRequestError, requestPasswordReset } from "@/lib/auth-api";
import {
  EmailRequestReceipt,
  type EmailRequest,
} from "@/components/account/email-request-receipt/email-request-receipt";

type PasswordResetRequestDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialEmail: string;
  children: ReactNode;
};

export const PasswordResetRequestDialog = ({
  open,
  onOpenChange,
  initialEmail,
  children,
}: PasswordResetRequestDialogProps) => {
  const [request, setRequest] = useState<EmailRequest>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const requestEmail = async (email: string) => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const { resendAfterSeconds } = await requestPasswordReset(email);
      setRequest({ email, availableAt: Date.now() + resendAfterSeconds * 1000 });
    } catch (reason) {
      const status = reason instanceof AuthRequestError ? reason.status : undefined;
      setError(
        status === 400
          ? "Check the email address and try again."
          : "Could not request a password reset email. Please try again.",
      );
    } finally {
      setPending(false);
    }
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    void requestEmail(String(formData.get("email") ?? "").trim());
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setError(undefined);
        onOpenChange(next);
      }}
    >
      {children}
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-sm overflow-y-auto rounded-lg">
        <DialogHeader>
          <DialogTitle>{request ? "Check your inbox" : "Reset your password"}</DialogTitle>
          <DialogDescription role={request ? "status" : undefined}>
            {request
              ? "If there's an account with that email, we've sent a password reset link."
              : "Enter the email address you used for your account."}
          </DialogDescription>
        </DialogHeader>
        {request ? (
          <EmailRequestReceipt
            request={request}
            resendLabel="Resend reset email"
            pending={pending}
            onResend={() => void requestEmail(request.email)}
            onChangeEmail={() => {
              setError(undefined);
              setRequest(undefined);
            }}
          />
        ) : (
          <form className="grid gap-3" onSubmit={onSubmit}>
            <div className="grid gap-2">
              <Label htmlFor="password-reset-email">Email</Label>
              <Input
                id="password-reset-email"
                name="email"
                type="email"
                autoComplete="email"
                defaultValue={initialEmail}
                maxLength={254}
                required
                readOnly={pending}
              />
            </div>
            <Button type="submit" className="btn-neon justify-self-start" disabled={pending}>
              Send reset email
            </Button>
          </form>
        )}
        {pending && (
          <p className="muted" role="status">
            Requesting a password reset email…
          </p>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
};
