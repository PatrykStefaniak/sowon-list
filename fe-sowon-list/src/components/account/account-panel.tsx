import { useEffect, useState } from "react";
import { useRouteContext } from "@tanstack/react-router";
import { Button } from "@/components/common/button";
import { useSession } from "@/hooks/use-session";
import type { AccountEmailLink } from "@/lib/account-email-link";
import { GoogleSignInButton } from "./google-sign-in-button";
import { PasswordResetConfirmDialog } from "./password-reset-confirm-dialog";
import { PasswordResetRequestDialog } from "./password-reset-request-dialog";
import { RegistrationDialog, type RegistrationMode } from "./registration-dialog";
import { SignInForm } from "./sign-in-form";
import { VerifyEmailDialog } from "./verify-email-dialog";

export const AccountPanel = () => {
  const { account, retry } = useSession();
  const { takeAccountEmailLink, googleSignInFailed } = useRouteContext({ from: "__root__" });
  const [registrationMode, setRegistrationMode] = useState<RegistrationMode>(null);
  const [emailLink, setEmailLink] = useState<AccountEmailLink>();
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [passwordUpdated, setPasswordUpdated] = useState(false);

  useEffect(() => {
    const link = takeAccountEmailLink();
    if (link) setEmailLink(link);
  }, [takeAccountEmailLink]);

  const dismissEmailLink = () => setEmailLink(undefined);

  return (
    <section className="glass panel" aria-labelledby="account-heading">
      <h2 className="panel__label" id="account-heading">
        // Account
      </h2>
      {googleSignInFailed && account === null && (
        <p role="alert" className="error">
          Google sign-in didn’t complete. You can try again or sign in with email.
        </p>
      )}
      {passwordUpdated && (
        <p role="status" className="text-sm">
          {account === null
            ? "Password updated. Sign in with your new password."
            : "Password updated."}
        </p>
      )}
      {retry ? (
        <>
          <p className="error" role="alert">
            Could not check your session.
          </p>
          <Button type="button" variant="outline" className="justify-self-start" onClick={retry}>
            Retry session check
          </Button>
        </>
      ) : account === undefined ? (
        <p className="muted" role="status">
          Checking your session…
        </p>
      ) : account ? (
        <p className="wrap-anywhere">{account.email}</p>
      ) : null}
      <PasswordResetRequestDialog
        open={recoveryOpen}
        onOpenChange={setRecoveryOpen}
        initialEmail={recoveryEmail}
      >
        {account === null && <SignInForm onForgotPassword={setRecoveryEmail} />}
      </PasswordResetRequestDialog>
      {account === null && <GoogleSignInButton />}
      <RegistrationDialog
        mode={registrationMode}
        onModeChange={setRegistrationMode}
        showTrigger={account === null}
      />
      {emailLink?.flow === "verify-email" && (
        <VerifyEmailDialog
          token={emailLink.token}
          onDismiss={dismissEmailLink}
          onRequestAnotherLink={() => {
            dismissEmailLink();
            setRegistrationMode("resend");
          }}
        />
      )}
      {emailLink?.flow === "reset-password" && (
        <PasswordResetConfirmDialog
          token={emailLink.token}
          onDismiss={dismissEmailLink}
          onRequestAnotherLink={() => {
            dismissEmailLink();
            setRecoveryOpen(true);
          }}
          onReset={() => {
            dismissEmailLink();
            setPasswordUpdated(true);
          }}
        />
      )}
    </section>
  );
};
