import { useRef, useState, type SubmitEvent } from "react";
import { Button } from "@/components/common/button/button";
import { DialogTrigger } from "@/components/common/dialog/dialog";
import { Input } from "@/components/common/input/input";
import { Label } from "@/components/common/label/label";
import { useSessionActions } from "@/hooks/use-session";
import { signIn, AuthRequestError } from "@/lib/auth-api";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/password-fields";

type SignInFormProps = {
  onForgotPassword: (email: string) => void;
};

const signInMessage = (error: unknown) => {
  const status = error instanceof AuthRequestError ? error.status : undefined;
  switch (status) {
    case 400:
      return "Check your email address and password.";
    case 401:
      return "Could not sign in with that email and password.";
    case 429:
      return "Too many sign-in attempts. Try again later.";
    default:
      return "Sign-in is unavailable right now. Please try again.";
  }
};

export const SignInForm = ({ onForgotPassword }: SignInFormProps) => {
  const { setAccount } = useSessionActions();
  const emailInput = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    setPending(true);
    setError(undefined);
    try {
      await setAccount(await signIn(email, password));
    } catch (error) {
      setError(signInMessage(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="grid gap-3" onSubmit={onSubmit}>
      <div className="grid gap-2">
        <Label htmlFor="account-email">Email</Label>
        <Input
          ref={emailInput}
          id="account-email"
          name="email"
          type="email"
          autoComplete="username"
          maxLength={254}
          required
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="account-password">Password</Label>
        <Input
          id="account-password"
          name="password"
          type="password"
          autoComplete="current-password"
          minLength={PASSWORD_MIN_LENGTH}
          maxLength={PASSWORD_MAX_LENGTH}
          required
        />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="btn-neon" disabled={pending}>
          {pending ? "Signing in…" : "Sign in"}
        </Button>
        <DialogTrigger asChild>
          <Button
            type="button"
            variant="link"
            className="px-0"
            disabled={pending}
            onClick={() => onForgotPassword(emailInput.current?.value.trim() ?? "")}
          >
            Forgot your password?
          </Button>
        </DialogTrigger>
      </div>
    </form>
  );
};
