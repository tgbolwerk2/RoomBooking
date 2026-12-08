import {
  CircleAlertIcon,
  EllipsisIcon,
  HandCoinsIcon,
  PencilIcon,
  Trash2Icon,
} from "lucide-react";
import type { ReactNode } from "react";

import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { deleteActivity, setActivityDone, track } from "@/data/mutations";
import { useCrmActions } from "@/features/actions/crm-actions";
import { ContactKeyLink } from "@/features/contacts/contact-key-link";
import { contactName } from "@/features/contacts/contact-name";
import { formatDate, formatRelativeDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { ActivityTypeIcon } from "./activity-icons";
import type { ActivityItem as Activity } from "./api";
import { activityTypeLabel, dueState, dueText, isDone } from "./rules";

/** Tick a planned activity off, or reopen it: the row changes at once. */
export const useCompleteActivity = () => ({
  isPending: false,
  mutate: ({ activity, done }: { activity: Activity; done: boolean }) => {
    void track(setActivityDone(activity, done), {
      description: activity.Subject,
      failure: "Couldn’t update the activity",
      success: done ? "Marked done" : "Reopened",
    });
  },
});

/** When a planned activity is due, in words, with "Overdue" called out. */
export const DueLabel = ({ activity }: { activity: Activity }) => {
  const state = dueState(activity);
  const text = dueText(activity);
  if (state === "overdue") {
    return (
      <Badge
        className="bg-warning text-warning-foreground border-transparent"
        variant="outline"
      >
        <CircleAlertIcon />
        {text}
      </Badge>
    );
  }
  return (
    <span className={cn(state === "today" && "text-foreground font-medium")}>
      {text}
    </span>
  );
};

interface ActivityItemProps {
  activity: Activity;
  /** Show who it was with, for lists that span contacts. */
  showContact?: boolean;
  onDelete: (activity: Activity) => void;
  /** Extra trailing content, such as a deal link. */
  children?: ReactNode;
}

/** One activity: a planned one can be ticked off; a logged one reads as history. */
export const ActivityItem = ({
  activity,
  children,
  onDelete,
  showContact,
}: ActivityItemProps) => {
  const actions = useCrmActions();
  const complete = useCompleteActivity();
  const fields = activity;
  const done = isDone(fields);
  const who = contactName({
    Company: fields["Contacts::Company"],
    "First Name": fields["Contacts::First Name"],
    "Last Name": fields["Contacts::Last Name"],
  });
  const checkboxLabel = done
    ? `Reopen ${fields.Subject}`
    : `Mark ${fields.Subject} done`;

  return (
    <li className="flex items-start gap-3 py-3">
      {done ? (
        <ActivityTypeIcon type={fields.Type} />
      ) : (
        <span className="flex size-8 shrink-0 items-center justify-center">
          <Checkbox
            aria-label={checkboxLabel}
            checked={done}
            disabled={complete.isPending}
            onCheckedChange={(checked) =>
              complete.mutate({ activity, done: checked === true })
            }
          />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="text-sm font-medium break-words">
          {fields.Subject || activityTypeLabel(fields.Type)}
        </p>
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {done ? null : (
            <>
              <DueLabel activity={activity} />
              <span aria-hidden>·</span>
            </>
          )}
          <span>{activityTypeLabel(fields.Type)}</span>
          {showContact && fields.ID_Contact ? (
            <>
              <span aria-hidden>·</span>
              <ContactKeyLink
                className="font-normal"
                contactKey={fields.ID_Contact}
              >
                {who}
                {fields["Contacts::Company"] &&
                who !== fields["Contacts::Company"]
                  ? `, ${fields["Contacts::Company"]}`
                  : ""}
              </ContactKeyLink>
            </>
          ) : null}
          {fields["Activity_Deal::Name"] ? (
            <>
              <span aria-hidden>·</span>
              <span className="inline-flex items-center gap-1">
                <HandCoinsIcon aria-hidden className="size-3" />
                {fields["Activity_Deal::Name"]}
              </span>
            </>
          ) : null}
          {children}
        </div>
        {fields.Notes ? (
          <p className="text-muted-foreground mt-1 text-sm whitespace-pre-line">
            {fields.Notes}
          </p>
        ) : null}
      </div>
      <div className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs">
        {done ? (
          <time title={formatDate(fields.Date_Activity)}>
            {formatRelativeDate(fields.Date_Activity)}
          </time>
        ) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              aria-label={`Actions for ${fields.Subject || activityTypeLabel(fields.Type)}`}
              size="icon-sm"
              variant="ghost"
            >
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem onSelect={() => actions.editActivity(activity)}>
                <PencilIcon />
                Edit
              </DropdownMenuItem>
              <DropdownMenuItem
                onSelect={() => onDelete(activity)}
                variant="destructive"
              >
                <Trash2Icon />
                Delete
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </li>
  );
};

export const DeleteActivityDialog = ({
  activity,
  onOpenChange,
  open,
}: {
  activity?: Activity;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => (
  <ConfirmDeleteDialog
    confirmLabel="Delete"
    description="It disappears from the contact’s history. This can’t be undone."
    failure="Couldn’t delete the activity"
    onConfirm={() => (activity ? deleteActivity(activity) : undefined)}
    onOpenChange={onOpenChange}
    open={open}
    success="Activity deleted"
    title={`Delete “${activity?.Subject || "this activity"}”?`}
  />
);
