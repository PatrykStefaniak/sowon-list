import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/common/button/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/common/dialog/dialog";
import { Input } from "@/components/common/input/input";
import { Label } from "@/components/common/label/label";
import { AuthRequestError, register, resendVerificationEmail } from "@/lib/auth-api";
import { getNewPasswordError } from "@/lib/password-fields";
import {
  EmailRequestReceipt,
  type EmailRequest,
} from "@/components/account/email-request-receipt/email-request-receipt";
import { NewPasswordFields } from "@/components/account/new-password-fields/new-password-fields";

export type RegistrationMode = "register" | "resend" | null;

type RegistrationDialogProps = {
  mode: RegistrationMode;
  onModeChange: (mode: RegistrationMode) => void;
  showTrigger: boolean;
};

export const RegistrationDialog = ({
  mode,
  onModeChange,
  showTrigger,
}: RegistrationDialogProps) => {
  const [request, setRequest] = useState<EmailRequest>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const open = mode !== null;
  const resendOnly = mode === "resend";

  const requestEmail = async (email: string, password?: string) => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const { resendAfterSeconds } =
        password === undefined
          ? await resendVerificationEmail(email)
          : await register(email, password);
      setRequest({ email, availableAt: Date.now() + resendAfterSeconds * 1000 });
    } catch (reason) {
      const status = reason instanceof AuthRequestError ? reason.status : undefined;
      setError(
        status === 400
          ? "Check the information you entered and try again."
          : "Could not request a confirmation email. Please try again.",
      );
    } finally {
      setPending(false);
    }
  };

  const onSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    if (resendOnly) {
      void requestEmail(email);
      return;
    }

    const password = String(formData.get("password") ?? "");
    const passwordError = getNewPasswordError(password, formData.get("repeatPassword"));
    if (passwordError) {
      setError(passwordError);
      return;
    }
    void requestEmail(email, password);
  };

  const changeMode = (next: RegistrationMode) => {
    if (pending) return;
    setError(undefined);
    onModeChange(next);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => changeMode(next ? "register" : null)}>
      {showTrigger && (
        <DialogTrigger asChild>
          <Button type="button" variant="outline" className="justify-self-start">
            Register
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg">
        <DialogHeader>
          <DialogTitle>
            {request ? "Check your inbox" : resendOnly ? "Resend confirmation email" : "Register"}
          </DialogTitle>
          <DialogDescription role={request ? "status" : undefined}>
            {request
              ? "Confirmation email sent! Check your inbox for the link."
              : resendOnly
                ? "Enter the email address you used to register."
                : "Confirm your email before signing in."}
          </DialogDescription>
        </DialogHeader>
        {request ? (
          <EmailRequestReceipt
            request={request}
            resendLabel="Resend confirmation email"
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
              <Label htmlFor="register-email">Email</Label>
              <Input
                id="register-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                readOnly={pending}
              />
            </div>
            {!resendOnly && <NewPasswordFields idPrefix="register" readOnly={pending} />}
            <Button type="submit" className="btn-neon justify-self-start" disabled={pending}>
              {resendOnly ? "Resend confirmation email" : "Register"}
            </Button>
          </form>
        )}
        {pending && (
          <p className="muted" role="status">
            Requesting a confirmation email…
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
