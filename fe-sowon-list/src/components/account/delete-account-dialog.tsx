import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/common/alert-dialog/alert-dialog";
import { Button } from "@/components/common/button/button";

type DeleteAccountDialogProps = {
  email: string;
  pending: boolean;
  error: string | undefined;
  onCancel: () => void;
  onDelete: () => void;
};

export const DeleteAccountDialog = ({
  email,
  pending,
  error,
  onCancel,
  onDelete,
}: DeleteAccountDialogProps) => (
  <AlertDialog open onOpenChange={(open) => !open && !pending && onCancel()}>
    <AlertDialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-lg">
      <AlertDialogHeader>
        <AlertDialogTitle>Delete account?</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">
          This will permanently delete the account for {email} and sign it out on all devices. This
          cannot be undone.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
        <Button type="button" variant="destructive" disabled={pending} onClick={onDelete}>
          {pending ? "Deleting…" : "Permanently delete account"}
        </Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);
