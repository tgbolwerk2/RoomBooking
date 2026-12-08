import {
  ArrowDownIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  EllipsisIcon,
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
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { moveDeal, track } from "@/data/mutations";
import { useCrmActions } from "@/features/actions/crm-actions";
import { contactName } from "@/features/contacts/contact-name";
import { useValueList } from "@/features/value-lists/api";

import type { DealItem } from "./api";
import { nextStage, stageLabel } from "./stages";

/**
 * Move a deal to another stage. The card moves and the figures change at
 * once; FileMaker's answer brings its own probability and weighted value.
 */
export const useMoveDeal = () => ({
  mutate: ({ deal, stage }: { deal: DealItem; stage: string }) => {
    void track(moveDeal(deal, stage), {
      failure: `Couldn’t move ${deal.Name}`,
      success: `${deal.Name} moved to ${stageLabel(stage)}`,
    });
  },
});

interface DealActionsMenuProps {
  deal: DealItem;
  onDelete: (deal: DealItem) => void;
  /** On the board: move the card one place up or down its column. */
  onMoveUp?: () => void;
  onMoveDown?: () => void;
}

/** Advance, move to any stage, log against, edit or delete a deal. */
export const DealActionsMenu = ({
  deal,
  onDelete,
  onMoveDown,
  onMoveUp,
}: DealActionsMenuProps) => {
  const actions = useCrmActions();
  const stages = useValueList("DealStage", deal.Stage);
  const move = useMoveDeal();
  const next = nextStage(deal.Stage);
  const fields = deal;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`Actions for ${fields.Name}`}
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
          {next ? (
            <DropdownMenuItem
              onSelect={() => move.mutate({ deal, stage: next })}
            >
              <ArrowRightIcon />
              {`Move to ${stageLabel(next)}`}
            </DropdownMenuItem>
          ) : null}
          {onMoveUp ? (
            <DropdownMenuItem onSelect={onMoveUp}>
              <ArrowUpIcon />
              Move up
            </DropdownMenuItem>
          ) : null}
          {onMoveDown ? (
            <DropdownMenuItem onSelect={onMoveDown}>
              <ArrowDownIcon />
              Move down
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>Change stage</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuLabel>Stage</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                onValueChange={(stage) => {
                  if (stage !== fields.Stage) {
                    move.mutate({ deal, stage });
                  }
                }}
                value={fields.Stage}
              >
                {stages.map((stage) => (
                  <DropdownMenuRadioItem key={stage} value={stage}>
                    {stageLabel(stage)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          <DropdownMenuItem
            onSelect={() =>
              actions.logActivity({
                contactKey: fields.ID_Contact,
                contactLabel: contactName({
                  Company: fields["Contacts::Company"],
                  "First Name": fields["Contacts::First Name"],
                  "Last Name": fields["Contacts::Last Name"],
                }),
                dealKey: fields.ID,
              })
            }
          >
            <MessageSquarePlusIcon />
            Log activity
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={() => actions.editDeal(deal)}>
            <PencilIcon />
            Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => onDelete(deal)}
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
