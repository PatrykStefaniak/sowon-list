import { useState, type SubmitEvent } from "react";
import { Button } from "@/components/common/button";
import { Input } from "@/components/common/input";
import { Label } from "@/components/common/label";
import { signIn, AuthRequestError, type Account } from "@/lib/auth-api";

type SignInFormProps = {
  onSignIn: (account: Account) => Promise<void>;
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

export const SignInForm = ({ onSignIn }: SignInFormProps) => {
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
      await onSignIn(await signIn(email, password));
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
          maxLength={128}
          required
        />
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Button type="submit" className="btn-neon justify-self-start" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
};
