import { useId, useState } from "react";
import type { FormEvent } from "react";

import { TextAreaField, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addActivity, track, updateActivity } from "@/data/mutations";
import { contactName } from "@/features/contacts/contact-name";
import { ContactPicker } from "@/features/contacts/contact-picker";
import { useContactDeals } from "@/features/deals/api";
import { isOpenStage, stageLabel } from "@/features/deals/stages";
import { useValueList } from "@/features/value-lists/api";

import {
  toActivityInput,
  toFormValues,
  validateActivityForm,
} from "./activity-form-values";
import type {
  ActivityFormErrors,
  ActivityFormValues,
} from "./activity-form-values";
import { ActivityGlyph } from "./activity-icons";
import type { ActivityItem } from "./api";
import { activityTypeLabel, defaultSubject } from "./rules";

export interface ActivityFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activity?: ActivityItem;
  prefill?: Partial<ActivityFormValues>;
}

/** Radix Select reserves "" for "no value". */
const NO_DEAL = "__none__";

/** The contact's open deals (and the one already linked), to link this to. */
const DealChoice = ({
  contactKey,
  onChange,
  value,
}: {
  contactKey: string;
  value: string;
  onChange: (dealKey: string) => void;
}) => {
  const id = useId();
  const deals = useContactDeals(contactKey);
  const choices =
    deals.data?.filter(
      (deal) => isOpenStage(deal.Stage) || deal.ID === value
    ) ?? [];
  if (choices.length === 0) {
    return null;
  }
  return (
    <Field className="sm:col-span-2">
      <FieldLabel htmlFor={id}>Deal</FieldLabel>
      <Select
        onValueChange={(next) => onChange(next === NO_DEAL ? "" : next)}
        value={value || NO_DEAL}
      >
        <SelectTrigger className="w-full" id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            <SelectItem value={NO_DEAL}>Not about a deal</SelectItem>
            {choices.map((deal) => (
              <SelectItem key={deal.ID} value={deal.ID}>
                {deal.Name}
                <span className="text-muted-foreground">
                  {stageLabel(deal.Stage)}
                </span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
};

/** The dialog's words: logging, planning, or editing either. */
const formCopy = (isNew: boolean, done: boolean) => {
  const description = done
    ? "Record a conversation or a note, so the next person knows where things stand."
    : "Plan the next step. It shows up on the dashboard when it’s due.";
  if (!isNew) {
    return {
      description,
      submit: "Save changes",
      title: "Edit activity",
    };
  }
  return done
    ? {
        description,
        submit: "Log activity",
        title: "Log activity",
      }
    : {
        description,
        submit: "Plan follow-up",
        title: "Plan a follow-up",
      };
};

const ActivityForm = ({
  activity,
  onClose,
  prefill,
}: {
  activity?: ActivityItem;
  prefill?: Partial<ActivityFormValues>;
  onClose: () => void;
}) => {
  const isNew = !activity;
  const [values, setValues] = useState(() => toFormValues(activity, prefill));
  const [errors, setErrors] = useState<ActivityFormErrors>({});
  const types = useValueList("ActivityType", values.type);
  const contactId = useId();
  const typeId = useId();

  const update = (changes: Partial<ActivityFormValues>) => {
    setValues((current) => ({ ...current, ...changes }));
    setErrors((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([key]) => !(key in changes))
      )
    );
  };

  /** The activity shows in the history or the plans at once; FileMaker follows. */
  const save = {
    isPending: false,
    mutate: (formValues: ActivityFormValues) => {
      const input = toActivityInput(formValues);
      const transaction = activity
        ? updateActivity(activity, input)
        : addActivity(input);
      onClose();
      void track(transaction, {
        description: input.Subject,
        failure: "Couldn’t save the activity",
        success: formValues.done ? "Activity logged" : "Follow-up planned",
      });
    },
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validateActivityForm(values);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      save.mutate(values);
    }
  };

  const suggested = defaultSubject(values.type, values.contactLabel || "them");
  const copy = formCopy(isNew, values.done);

  return (
    <form noValidate onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.description}</DialogDescription>
      </DialogHeader>

      <FieldGroup className="grid gap-4 py-6 sm:grid-cols-2">
        <ToggleGroup
          aria-label="Logged or planned"
          className="sm:col-span-2"
          onValueChange={(value) => {
            if (value) {
              update({ done: value === "done" });
            }
          }}
          type="single"
          value={values.done ? "done" : "planned"}
          variant="outline"
        >
          <ToggleGroupItem className="flex-1" value="done">
            It happened
          </ToggleGroupItem>
          <ToggleGroupItem className="flex-1" value="planned">
            It’s planned
          </ToggleGroupItem>
        </ToggleGroup>

        <Field
          className="sm:col-span-2"
          data-invalid={errors.type ? true : undefined}
        >
          <FieldLabel id={typeId}>Type</FieldLabel>
          <ToggleGroup
            aria-labelledby={typeId}
            className="flex-wrap justify-start"
            onValueChange={(value) => {
              if (value) {
                update({ type: value });
              }
            }}
            spacing={2}
            type="single"
            value={values.type}
            variant="outline"
          >
            {types.map((type) => (
              <ToggleGroupItem className="px-3" key={type} value={type}>
                <ActivityGlyph type={type} />
                {activityTypeLabel(type)}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          {errors.type ? <FieldError>{errors.type}</FieldError> : null}
        </Field>

        <Field
          className="sm:col-span-2"
          data-invalid={errors.contactKey ? true : undefined}
        >
          <FieldLabel htmlFor={contactId}>
            Contact
            <span className="text-muted-foreground">*</span>
          </FieldLabel>
          <ContactPicker
            id={contactId}
            invalid={Boolean(errors.contactKey)}
            onChange={(contact) =>
              update({
                contactKey: contact.PrimaryKey,
                contactLabel: contactName(contact),
                dealKey: "",
              })
            }
            value={{ key: values.contactKey, label: values.contactLabel }}
          />
          {errors.contactKey ? (
            <FieldError>{errors.contactKey}</FieldError>
          ) : null}
        </Field>

        {values.contactKey ? (
          <DealChoice
            contactKey={values.contactKey}
            onChange={(dealKey) => update({ dealKey })}
            value={values.dealKey}
          />
        ) : null}

        <TextField
          autoFocus={Boolean(prefill?.contactKey)}
          className="sm:col-span-2"
          error={errors.subject}
          label="Subject"
          onChange={(subject) => update({ subject })}
          placeholder={suggested ?? "Send the revised proposal"}
          value={values.subject}
        />
        <TextField
          description={values.done ? undefined : "Leave blank for “someday”."}
          error={errors.date}
          label={values.done ? "Date" : "Due"}
          onChange={(date) => update({ date })}
          type="date"
          value={values.date}
        />
        <div className="sm:col-span-2">
          <TextAreaField
            label="Notes"
            onChange={(notes) => update({ notes })}
            placeholder={values.done ? "What was said, what was agreed" : ""}
            rows={4}
            value={values.notes}
          />
        </div>
      </FieldGroup>

      <DialogFooter>
        <Button onClick={onClose} type="button" variant="outline">
          Cancel
        </Button>
        <Button disabled={save.isPending} type="submit">
          {save.isPending ? <Spinner data-icon="inline-start" /> : null}
          {copy.submit}
        </Button>
      </DialogFooter>
    </form>
  );
};

export const ActivityFormDialog = ({
  activity,
  onOpenChange,
  open,
  prefill,
}: ActivityFormDialogProps) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
      {open ? (
        <ActivityForm
          activity={activity}
          key={activity?.recordId ?? "new"}
          onClose={() => onOpenChange(false)}
          prefill={prefill}
        />
      ) : null}
    </DialogContent>
  </Dialog>
);
