import { Button } from "@/components/common/button";
import type { Account } from "@/lib/auth-api";
import { SignInForm } from "./sign-in-form";

type AccountPanelProps = {
  account: Account | null | undefined;
  onRetry: (() => void) | undefined;
  onSignIn: (account: Account) => Promise<void>;
};

export const AccountPanel = ({ account, onRetry, onSignIn }: AccountPanelProps) => (
  <section className="glass panel" aria-labelledby="account-heading">
    <h2 className="panel__label" id="account-heading">
      // Account
    </h2>
    {onRetry ? (
      <>
        <p className="error" role="alert">
          Could not check your session.
        </p>
        <Button type="button" variant="outline" className="justify-self-start" onClick={onRetry}>
          Retry session check
        </Button>
      </>
    ) : account === undefined ? (
      <p className="muted" role="status">
        Checking your session…
      </p>
    ) : account ? (
      <p className="wrap-anywhere">{account.email}</p>
    ) : (
      <SignInForm onSignIn={onSignIn} />
    )}
  </section>
);
