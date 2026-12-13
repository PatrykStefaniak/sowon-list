import { useEffect, useState } from "react";
import { Button } from "@/components/common/button";
import type { Account } from "@/lib/auth-api";
import { RegistrationDialog, type RegistrationMode } from "./registration-dialog";
import { SignInForm } from "./sign-in-form";
import { VerifyEmailDialog } from "./verify-email-dialog";

type AccountPanelProps = {
  account: Account | null | undefined;
  onRetry: (() => void) | undefined;
  onSignIn: (account: Account) => Promise<void>;
  takeVerificationToken: () => string | null | undefined;
};

export const AccountPanel = ({
  account,
  onRetry,
  onSignIn,
  takeVerificationToken,
}: AccountPanelProps) => {
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>(null);
  const [verificationToken, setVerificationToken] = useState<string | null>();

  useEffect(() => {
    const token = takeVerificationToken();
    if (token !== undefined) setVerificationToken(token);
  }, [takeVerificationToken]);

  return (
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
      <RegistrationDialog
        mode={registrationMode}
        onModeChange={setRegistrationMode}
        showTrigger={account === null}
      />
      {verificationToken !== undefined && (
        <VerifyEmailDialog
          token={verificationToken}
          onDismiss={() => setVerificationToken(undefined)}
          onRequestAnotherLink={() => {
            setVerificationToken(undefined);
            setRegistrationMode("resend");
          }}
          onSignIn={onSignIn}
        />
      )}
    </section>
  );
};
