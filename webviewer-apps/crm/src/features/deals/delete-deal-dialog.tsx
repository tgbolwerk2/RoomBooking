import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { deleteDeal } from "@/data/mutations";

import type { DealItem } from "./api";

export const DeleteDealDialog = ({
  deal,
  onOpenChange,
  open,
}: {
  deal?: DealItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <ConfirmDeleteDialog
    confirmLabel="Delete deal"
    description="The deal is removed. Activities logged against it stay on the contact’s history, no longer linked to a deal. This can’t be undone."
    failure="Couldn’t delete the deal"
    onConfirm={() => (deal ? deleteDeal(deal) : undefined)}
    onOpenChange={onOpenChange}
    open={open}
    success="Deal deleted"
    title={`Delete ${deal?.Name ?? "this deal"}?`}
  />
);
