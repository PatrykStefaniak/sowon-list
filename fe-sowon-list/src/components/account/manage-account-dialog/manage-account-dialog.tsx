import { Settings } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/common/button/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/common/dialog/dialog";
import { Label } from "@/components/common/label/label";
import { Switch } from "@/components/common/switch/switch";
import { useSessionActions } from "@/hooks/use-session";
import { AuthRequestError, deleteAccount, logOut, type Account } from "@/lib/auth-api";
import { AccountReauthDialog } from "@/components/account/account-reauth-dialog/account-reauth-dialog";
import { DeleteAccountDialog } from "@/components/account/delete-account-dialog/delete-account-dialog";

type ManageAccountDialogProps = {
  account: Account;
  resumeDeletion: boolean;
  onFlowEnd: (message?: string) => void;
};

type Step = "manage" | "confirm-delete" | "reauthenticate" | null;

export const ManageAccountDialog = ({
  account,
  resumeDeletion,
  onFlowEnd,
}: ManageAccountDialogProps) => {
  const { setAccount, refreshSession } = useSessionActions();
  const [step, setStep] = useState<Step>(resumeDeletion ? "confirm-delete" : null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  const changeStep = (next: Step) => {
    setError(undefined);
    setStep(next);
  };

  const endFlow = (message?: string) => {
    changeStep(null);
    onFlowEnd(message);
  };

  const signOut = async () => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      await logOut();
      await setAccount(null);
      endFlow();
    } catch {
      setError("Could not log out. Please try again.");
    } finally {
      setPending(false);
    }
  };

  const confirmDeletion = async () => {
    if (pending) return;
    setPending(true);
    setError(undefined);
    try {
      await deleteAccount(account.accountId);
      await setAccount(null);
      endFlow("Account deleted.");
    } catch (reason) {
      if (reason instanceof AuthRequestError) {
        if (reason.code === "reauthentication_required") {
          changeStep("reauthenticate");
          return;
        }
        if (reason.status === 401 || reason.code === "account_changed") {
          refreshSession();
          endFlow("Your session changed. No account was deleted.");
          return;
        }
        if (reason.status === 403) {
          setError("Could not verify this request. Please try again.");
          return;
        }
      }
      setError("Could not confirm account deletion. Please try again.");
    } finally {
      setPending(false);
    }
  };

  const backToSettings = () => {
    onFlowEnd();
    changeStep("manage");
  };

  return (
    <>
      <Dialog
        open={step === "manage"}
        onOpenChange={(open) => {
          if (pending) return;
          if (open) changeStep("manage");
          else endFlow();
        }}
      >
        <DialogTrigger asChild>
          <Button type="button" variant="ghost" size="icon" aria-label="Manage account">
            <Settings aria-hidden="true" />
          </Button>
        </DialogTrigger>
        <DialogContent
          className="w-[calc(100%-2rem)] max-w-sm rounded-lg"
          onCloseAutoFocus={(event) => {
            if (step !== null) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle>Manage account</DialogTitle>
            <DialogDescription className="wrap-anywhere">{account.email}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="account-notifications">Notifications</Label>
            <Switch id="account-notifications" checked={false} disabled />
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" disabled={pending} onClick={signOut}>
              {pending ? "Logging out…" : "Log out"}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => changeStep("confirm-delete")}
            >
              Delete account
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      {step === "confirm-delete" && (
        <DeleteAccountDialog
          email={account.email}
          pending={pending}
          error={error}
          onCancel={backToSettings}
          onDelete={confirmDeletion}
        />
      )}
      {step === "reauthenticate" && (
        <AccountReauthDialog
          account={account}
          onCancel={backToSettings}
          onVerified={() => changeStep("confirm-delete")}
          onAccountChanged={() =>
            endFlow("You signed in to a different account. No account was deleted.")
          }
        />
      )}
    </>
  );
};
