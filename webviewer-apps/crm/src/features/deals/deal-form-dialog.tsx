import { useId, useState } from "react";
import type { FormEvent } from "react";

import {
  ChoiceSelect,
  TextAreaField,
  TextField,
} from "@/components/form-fields";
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
import { Spinner } from "@/components/ui/spinner";
import { addDeal, track, updateDeal } from "@/data/mutations";
import { contactName } from "@/features/contacts/contact-name";
import { ContactPicker } from "@/features/contacts/contact-picker";
import { useValueList } from "@/features/value-lists/api";
import { formatCurrency, formatPercent } from "@/lib/format";

import type { DealItem } from "./api";
import {
  parseAmount,
  toDealInput,
  toFormValues,
  validateDealForm,
} from "./deal-form-values";
import type { DealFormErrors, DealFormValues } from "./deal-form-values";
import { STAGE_PROBABILITY, stageLabel } from "./stages";

export interface DealFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The deal to edit; omit to create one. */
  deal?: DealItem;
  /** Starting values for a new deal, such as its contact or stage. */
  prefill?: Partial<DealFormValues>;
}

const DealForm = ({
  deal,
  onClose,
  prefill,
}: {
  deal?: DealItem;
  prefill?: Partial<DealFormValues>;
  onClose: () => void;
}) => {
  const isNew = !deal;
  const [values, setValues] = useState(() => toFormValues(deal, prefill));
  const [errors, setErrors] = useState<DealFormErrors>({});
  const stages = useValueList("DealStage", values.stage);
  const contactId = useId();

  const set = (name: keyof DealFormValues) => (value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) {
      setErrors((current) => ({ ...current, [name]: undefined }));
    }
  };

  /** The deal shows on the board at once; FileMaker follows. */
  const save = {
    isPending: false,
    mutate: (formValues: DealFormValues) => {
      const input = toDealInput(formValues);
      const transaction = deal ? updateDeal(deal, input) : addDeal(input);
      onClose();
      void track(transaction, {
        description: formValues.name.trim(),
        failure: "Couldn’t save the deal",
        success: isNew ? "Deal added" : undefined,
      });
    },
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validateDealForm(values);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      save.mutate(values);
    }
  };

  const amount = parseAmount(values.amount);
  const probability = STAGE_PROBABILITY[values.stage];
  const weighted =
    amount !== undefined && probability !== undefined
      ? `${formatPercent(probability)} likely · ${formatCurrency(amount * probability)} weighted`
      : undefined;

  return (
    <form noValidate onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{isNew ? "New deal" : "Edit deal"}</DialogTitle>
        <DialogDescription>
          {isNew
            ? "Track an opportunity from first conversation to signature."
            : `Update ${deal.Name}.`}
        </DialogDescription>
      </DialogHeader>

      <FieldGroup className="grid gap-4 py-6 sm:grid-cols-2">
        <TextField
          autoFocus
          className="sm:col-span-2"
          error={errors.name}
          label="Deal"
          onChange={set("name")}
          placeholder="Annual renewal"
          required
          value={values.name}
        />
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
            onChange={(contact) => {
              setValues((current) => ({
                ...current,
                contactKey: contact.PrimaryKey,
                contactLabel: contactName(contact),
              }));
              setErrors((current) => ({ ...current, contactKey: undefined }));
            }}
            value={{ key: values.contactKey, label: values.contactLabel }}
          />
          {errors.contactKey ? (
            <FieldError>{errors.contactKey}</FieldError>
          ) : null}
        </Field>
        <ChoiceSelect
          error={errors.stage}
          label="Stage"
          onChange={set("stage")}
          optionLabel={stageLabel}
          options={stages}
          value={values.stage}
        />
        <TextField
          description={weighted ?? "What the deal is worth if it closes."}
          error={errors.amount}
          inputMode="decimal"
          label="Amount"
          onChange={set("amount")}
          placeholder="0"
          value={values.amount}
        />
        <TextField
          className="sm:col-span-2"
          description="Open deals past this date show as overdue."
          label="Expected close"
          onChange={set("expectedClose")}
          type="date"
          value={values.expectedClose}
        />
        <div className="sm:col-span-2">
          <TextAreaField
            label="Notes"
            onChange={set("notes")}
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
          {isNew ? "Add deal" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
};

export const DealFormDialog = ({
  deal,
  onOpenChange,
  open,
  prefill,
}: DealFormDialogProps) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
      {open ? (
        <DealForm
          deal={deal}
          key={deal?.recordId ?? "new"}
          onClose={() => onOpenChange(false)}
          prefill={prefill}
        />
      ) : null}
    </DialogContent>
  </Dialog>
);
