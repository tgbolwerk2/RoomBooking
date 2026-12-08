import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { deleteContact } from "@/data/mutations";

import { contactName } from "./contact-name";
import type { ContactItem } from "./types";

/** Confirm, then delete a contact and everything FileMaker cascades with it. */
export const DeleteContactDialog = ({
  contact,
  onDeleted,
  onOpenChange,
  open,
}: {
  contact?: ContactItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted?: () => void;
}) => {
  const name = contact ? contactName(contact) : "";
  return (
    <ConfirmDeleteDialog
      confirmLabel="Delete contact"
      description={`This removes ${name} with their phone numbers, email and postal addresses, deals and activity history. It can’t be undone.`}
      failure="Couldn’t delete the contact"
      onConfirm={() => (contact ? deleteContact(contact) : undefined)}
      onDeleted={onDeleted}
      onOpenChange={onOpenChange}
      open={open}
      success={`${name} deleted`}
      title={`Delete ${name}?`}
    />
  );
};
