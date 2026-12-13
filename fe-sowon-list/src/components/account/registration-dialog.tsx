import { useEffect, useState, type SubmitEvent } from "react";
import { Button } from "@/components/common/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/common/dialog";
import { Input } from "@/components/common/input";
import { Label } from "@/components/common/label";
import { AuthRequestError, register, resendVerificationEmail } from "@/lib/auth-api";

export type RegistrationMode = "register" | "resend" | null;

type RegistrationDialogProps = {
  mode: RegistrationMode;
  onModeChange: (mode: RegistrationMode) => void;
  showTrigger: boolean;
};

const formatCountdown = (seconds: number) => {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m ${remainder}s`;
  return minutes > 0 ? `${minutes}m ${remainder}s` : `${remainder}s`;
};

export const RegistrationDialog = ({
  mode,
  onModeChange,
  showTrigger,
}: RegistrationDialogProps) => {
  const [request, setRequest] = useState<{ email: string; availableAt: number }>();
  const [now, setNow] = useState(Date.now);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const remaining = request ? Math.max(0, Math.ceil((request.availableAt - now) / 1000)) : 0;
  const open = mode !== null;
  const resendOnly = mode === "resend";

  useEffect(() => {
    if (!open || !request) return;
    const tick = () => {
      const currentTime = Date.now();
      setNow(currentTime);
      if (currentTime >= request.availableAt) window.clearInterval(timer);
    };
    const timer = window.setInterval(tick, 1000);
    tick();
    return () => window.clearInterval(timer);
  }, [open, request]);

  const requestEmail = async (email: string, password?: string) => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      const { resendAfterSeconds } =
        password === undefined
          ? await resendVerificationEmail(email)
          : await register(email, password);
      const receivedAt = Date.now();
      setNow(receivedAt);
      setRequest({ email, availableAt: receivedAt + resendAfterSeconds * 1000 });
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
    if (password.length < 15 || password.length > 128) {
      setError("Use 15–128 characters for your password.");
      return;
    }
    if (password !== formData.get("repeatPassword")) {
      setError("The passwords don’t match.");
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
              ? "If a confirmation email can be sent to this address, check your inbox for the link."
              : resendOnly
                ? "Enter the email address you used to register."
                : "Confirm your email before signing in."}
          </DialogDescription>
        </DialogHeader>
        {request ? (
          <div className="grid gap-3">
            <p className="wrap-anywhere text-sm">{request.email}</p>
            <Button
              type="button"
              className="btn-neon justify-self-start"
              disabled={pending || remaining > 0}
              onClick={() => {
                if (Date.now() >= request.availableAt) void requestEmail(request.email);
              }}
            >
              Resend confirmation email
            </Button>
            {remaining > 0 && (
              <p className="muted" role="timer">
                You can resend in {formatCountdown(remaining)}.
              </p>
            )}
            <Button
              type="button"
              variant="ghost"
              className="justify-self-start"
              disabled={pending}
              onClick={() => {
                setError(undefined);
                setRequest(undefined);
              }}
            >
              Use another email
            </Button>
          </div>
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
            {!resendOnly && (
              <>
                <div className="grid gap-2">
                  <Label htmlFor="register-password">Password</Label>
                  <Input
                    id="register-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={15}
                    maxLength={128}
                    readOnly={pending}
                    aria-describedby="register-password-length"
                  />
                  <p id="register-password-length" className="muted">
                    Use 15–128 characters.
                  </p>
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="register-repeat-password">Repeat password</Label>
                  <Input
                    id="register-repeat-password"
                    name="repeatPassword"
                    type="password"
                    autoComplete="new-password"
                    required
                    maxLength={128}
                    readOnly={pending}
                  />
                </div>
              </>
            )}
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
