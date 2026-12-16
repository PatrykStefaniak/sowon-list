import { useEffect, useState } from "react";
import { useRouteContext } from "@tanstack/react-router";
import { Button } from "@/components/common/button/button";
import { useSession } from "@/hooks/use-session";
import type { AccountEmailLink } from "@/lib/account-email-link";
import { GoogleSignInButton } from "@/components/account/google-sign-in-button/google-sign-in-button";
import { ManageAccountDialog } from "@/components/account/manage-account-dialog/manage-account-dialog";
import { PasswordResetConfirmDialog } from "@/components/account/password-reset-confirm-dialog/password-reset-confirm-dialog";
import { PasswordResetRequestDialog } from "@/components/account/password-reset-request-dialog/password-reset-request-dialog";
import {
  RegistrationDialog,
  type RegistrationMode,
} from "@/components/account/registration-dialog/registration-dialog";
import { SignInForm } from "@/components/account/sign-in-form/sign-in-form";
import { VerifyEmailDialog } from "@/components/account/verify-email-dialog/verify-email-dialog";

export const AccountPanel = () => {
  const { account, retry } = useSession();
  const { takeAccountEmailLink, googleSignInFailed, googleDeletionAccountId } = useRouteContext({
    from: "__root__",
  });
  const [deleteTarget, setDeleteTarget] = useState(googleDeletionAccountId);
  const [accountNotice, setAccountNotice] = useState<string>();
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
      {googleSignInFailed && account !== undefined && (
        <p role="alert" className="error">
          {account
            ? "Google sign-in didn’t complete. You can try again from account settings."
            : "Google sign-in didn’t complete. You can try again or sign in with email."}
        </p>
      )}
      {deleteTarget && account && deleteTarget !== account.accountId && (
        <p role="alert" className="error">
          You signed in to a different account. No account was deleted.
        </p>
      )}
      {accountNotice && (
        <p role="status" className="text-sm">
          {accountNotice}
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
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 wrap-anywhere">{account.email}</p>
          <ManageAccountDialog
            key={account.accountId}
            account={account}
            resumeDeletion={deleteTarget === account.accountId}
            onFlowEnd={(message) => {
              setDeleteTarget(undefined);
              setAccountNotice(message);
            }}
          />
        </div>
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
