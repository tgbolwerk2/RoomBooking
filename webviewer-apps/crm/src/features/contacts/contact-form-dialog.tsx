import { useId, useState } from "react";
import type { FormEvent } from "react";

import { ChoiceSelect, Suggestions, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { addContact, saveContact, track } from "@/data/mutations";
import { useValueList } from "@/features/value-lists/api";
import { inNameOrder } from "@/lib/names";

import { findEmailOwner, useCompanyNames } from "./api";
import {
  toContactInput,
  toFormValues,
  toNewContactExtras,
  validateContactForm,
} from "./contact-form-values";
import type {
  ContactFormErrors,
  ContactFormValues,
} from "./contact-form-values";
import { contactName, showsTitle, statusLabel } from "./contact-name";
import type { ContactItem } from "./types";

export interface ContactFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The contact to edit; omit to create one. */
  contact?: ContactItem;
  /** Starting values for a new contact, such as its company. */
  prefill?: Partial<ContactFormValues>;
  onSaved?: (recordId: string, created: boolean) => void;
}

const ContactForm = ({
  contact,
  onClose,
  onSaved,
  prefill,
}: {
  contact?: ContactItem;
  prefill?: Partial<ContactFormValues>;
  onClose: () => void;
  onSaved?: (recordId: string, created: boolean) => void;
}) => {
  const isNew = !contact;
  const companies = useCompanyNames();
  const [values, setValues] = useState(() => toFormValues(contact, prefill));
  const [errors, setErrors] = useState<ContactFormErrors>({});
  const titles = useValueList("Title", values.title);
  // Japanese and Korean put an honorific after the name, not a title before it.
  const withTitle = showsTitle();
  const statuses = useValueList("ContactStatus", values.status);
  const emailTypes = useValueList("Email Type", values.emailType);
  const phoneTypes = useValueList("Phone Type", values.phoneType);
  const companyList = useId();

  const set = (name: keyof ContactFormValues) => (value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) {
      setErrors((current) => ({ ...current, [name]: undefined }));
    }
  };

  const [adding, setAdding] = useState(false);

  /**
   * An edit shows at once and the dialog closes; FileMaker follows, and a
   * refusal rolls it back with a toast. A new contact shows in the lists at
   * once too, but the dialog waits for FileMaker's record id, because the
   * page it opens is addressed by it.
   */
  const save = async (formValues: ContactFormValues) => {
    const extras = toNewContactExtras(formValues);
    const owner = extras.email
      ? findEmailOwner(extras.email.address)
      : undefined;
    if (owner) {
      setErrors((current) => ({
        ...current,
        email: `${owner} already uses this address.`,
      }));
      return;
    }
    const input = toContactInput(formValues);
    if (contact) {
      onClose();
      await track(saveContact(contact, input), {
        description: contactName(input),
        failure: "Couldn’t save the contact",
        success: "Changes saved",
      });
      return;
    }
    setAdding(true);
    const recordId = await addContact(input, extras);
    setAdding(false);
    if (recordId) {
      onClose();
      onSaved?.(recordId, true);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validateContactForm(values, isNew);
    setErrors(found);
    if (Object.keys(found).length === 0) {
      void save(values);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit}>
      <DialogHeader>
        <DialogTitle>{isNew ? "New contact" : "Edit contact"}</DialogTitle>
        <DialogDescription>
          {isNew
            ? "Add a person you work with. A name or a company is enough to start."
            : `Update the details for ${contactName(contact)}.`}
        </DialogDescription>
      </DialogHeader>

      <div className="flex flex-col gap-6 py-6">
        <FieldSet>
          <FieldLegend variant="label">Person</FieldLegend>
          <FieldGroup
            className={
              withTitle
                ? "grid gap-4 sm:grid-cols-[7rem_1fr_1fr]"
                : "grid gap-4 sm:grid-cols-2"
            }
          >
            {withTitle && (
              <ChoiceSelect
                label="Title"
                noneLabel="None"
                onChange={set("title")}
                options={titles}
                value={values.title}
              />
            )}
            {inNameOrder(
              <TextField
                autoFocus
                error={errors.firstName}
                key="firstName"
                label="First name"
                onChange={set("firstName")}
                value={values.firstName}
              />,
              <TextField
                key="lastName"
                label="Last name"
                onChange={set("lastName")}
                value={values.lastName}
              />
            )}
          </FieldGroup>
        </FieldSet>

        <FieldSet>
          <FieldLegend variant="label">Work</FieldLegend>
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Company"
              list={companyList}
              onChange={set("company")}
              value={values.company}
            />
            <TextField
              label="Job title"
              onChange={set("jobTitle")}
              value={values.jobTitle}
            />
            <ChoiceSelect
              label="Status"
              noneLabel="No status"
              onChange={set("status")}
              optionLabel={statusLabel}
              options={statuses}
              value={values.status}
            />
            <TextField
              error={errors.website}
              inputMode="url"
              label="Website"
              onChange={set("website")}
              placeholder="example.com"
              value={values.website}
            />
          </FieldGroup>
          <Suggestions id={companyList} options={companies} />
        </FieldSet>

        {isNew ? (
          <FieldSet>
            <FieldLegend variant="label">Reach them</FieldLegend>
            <FieldGroup className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <TextField
                error={errors.email}
                inputMode="email"
                label="Email"
                onChange={set("email")}
                type="email"
                value={values.email}
              />
              <ChoiceSelect
                label="Email type"
                onChange={set("emailType")}
                options={emailTypes}
                value={values.emailType}
              />
              <TextField
                error={errors.phone}
                inputMode="tel"
                label="Phone"
                onChange={set("phone")}
                type="tel"
                value={values.phone}
              />
              <ChoiceSelect
                label="Phone type"
                onChange={set("phoneType")}
                options={phoneTypes}
                value={values.phoneType}
              />
            </FieldGroup>
          </FieldSet>
        ) : null}
      </div>

      <DialogFooter>
        <Button onClick={onClose} type="button" variant="outline">
          Cancel
        </Button>
        <Button disabled={adding} type="submit">
          {adding ? <Spinner data-icon="inline-start" /> : null}
          {isNew ? "Add contact" : "Save changes"}
        </Button>
      </DialogFooter>
    </form>
  );
};

export const ContactFormDialog = ({
  contact,
  onOpenChange,
  onSaved,
  open,
  prefill,
}: ContactFormDialogProps) => (
  <Dialog onOpenChange={onOpenChange} open={open}>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
      {open ? (
        // Mounted per opening, so the form starts from the contact every time.
        <ContactForm
          contact={contact}
          key={contact?.recordId ?? "new"}
          onClose={() => onOpenChange(false)}
          onSaved={onSaved}
          prefill={prefill}
        />
      ) : null}
    </DialogContent>
  </Dialog>
);
