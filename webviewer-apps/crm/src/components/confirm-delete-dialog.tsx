import type { Transaction } from "@tanstack/react-db";
import type { ReactNode } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { track } from "@/data/mutations";

interface ConfirmDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  /** Applies the delete to the collections; FileMaker follows. */
  onConfirm: () => Transaction | undefined;
  /** The toast once FileMaker has deleted it, e.g. "Contact deleted". */
  success: string;
  /** What failed, e.g. "Couldn’t delete the contact". */
  failure: string;
  onDeleted?: () => void;
}

/**
 * Every delete in the app asks first, and says what goes with it. Once
 * confirmed, the record leaves the screen at once; if FileMaker refuses, it
 * comes back and a toast says why.
 */
export const ConfirmDeleteDialog = ({
  confirmLabel,
  description,
  failure,
  onConfirm,
  onDeleted,
  onOpenChange,
  open,
  success,
  title,
}: ConfirmDeleteDialogProps) => (
  <AlertDialog onOpenChange={onOpenChange} open={open}>
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <AlertDialogAction
          onClick={() => {
            const transaction = onConfirm();
            onOpenChange(false);
            onDeleted?.();
            if (transaction) {
              void track(transaction, { failure, success });
            }
          }}
          variant="destructive"
        >
          {confirmLabel}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
);
