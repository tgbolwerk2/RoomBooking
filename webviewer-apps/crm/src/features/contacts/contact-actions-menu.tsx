import {
  EllipsisIcon,
  HandCoinsIcon,
  MessageSquarePlusIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCrmActions } from "@/features/actions/crm-actions";

import { contactName } from "./contact-name";
import type { ContactItem } from "./types";

interface ContactActionsMenuProps {
  contact: ContactItem;
  onDelete: (contact: ContactItem) => void;
}

/** The per-row menu: log, start a deal, edit, delete. */
export const ContactActionsMenu = ({
  contact,
  onDelete,
}: ContactActionsMenuProps) => {
  const actions = useCrmActions();
  const name = contactName(contact);
  const forContact = {
    contactKey: contact.PrimaryKey,
    contactLabel: name,
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`Actions for ${name}`}
          onClick={(event) => event.stopPropagation()}
          size="icon-sm"
          variant="ghost"
        >
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onClick={(event) => event.stopPropagation()}
      >
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={() => actions.logActivity(forContact)}>
            <MessageSquarePlusIcon />
            Log activity
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => actions.newDeal(forContact)}>
            <HandCoinsIcon />
            New deal
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={() => actions.editContact(contact)}>
            <PencilIcon />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => onDelete(contact)}
            variant="destructive"
          >
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
