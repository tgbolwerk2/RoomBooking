import type { Transaction } from "@tanstack/react-db";
import {
  CopyIcon,
  MailIcon,
  MapPinIcon,
  PencilIcon,
  PhoneIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { toast } from "sonner";

import { ConfirmDeleteDialog } from "@/components/confirm-delete-dialog";
import { ChoiceSelect, TextField } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  deleteAddress,
  deleteEmail,
  deletePhone,
  saveAddress,
  saveEmail,
  savePhone,
  track,
} from "@/data/mutations";
import { useValueList } from "@/features/value-lists/api";
import type { ValueListName } from "@/features/value-lists/api";
import { useDeleteTarget } from "@/hooks/use-delete-target";

import type {
  AddressInput,
  AddressItem,
  ContactMethods,
  EmailItem,
  PhoneItem,
} from "./api";
import {
  addressLines,
  telHref,
  validateAddress,
  validateEmail,
  validatePhone,
} from "./rules";

const contactMethods = {
  address: {
    add: "Add address",
    city: "City",
    country: "Country",
    deleteFailed: "Couldn’t delete the address",
    deleteTitle: "Delete this address?",
    deleted: "Address deleted",
    empty: "No addresses.",
    heading: "Addresses",
    /** How a row names an address, by its type when it has one. */
    item: (type: string) => (type ? `${type} address` : "postal address"),
    postalCode: "Postal code",
    saveFailed: "Couldn’t save the address",
    section: "Addresses",
    state: "State or region",
    street: "Street",
    street2: "Address line 2",
    type: "Address type",
  },
  copied: "Copied",
  copy: (item: string) => `Copy ${item}`,
  copyFailed: "Couldn’t copy in this window",
  delete: (item: string) => `Delete ${item}`,
  deleteConfirm: "Delete",
  edit: (item: string) => `Edit ${item}`,
  email: {
    add: "Add email",
    deleteFailed: "Couldn’t delete the email address",
    deleteTitle: "Delete this email address?",
    deleted: "Email address deleted",
    empty: "No email addresses.",
    heading: "Emails",
    item: (value: string) => `email ${value}`,
    label: "Email",
    saveFailed: "Couldn’t save the email address",
    section: "Email addresses",
    typeLabel: "Email type",
  },
  phone: {
    add: "Add phone",
    deleteFailed: "Couldn’t delete the phone number",
    deleteTitle: "Delete this phone number?",
    deleted: "Phone number deleted",
    empty: "No phone numbers.",
    heading: "Phones",
    item: (value: string) => `phone ${value}`,
    label: "Phone",
    saveFailed: "Couldn’t save the phone number",
    section: "Phone numbers",
    typeLabel: "Phone type",
  },
  /** The delete dialog's text before it knows what it is deleting. */
  record: {
    deleteFailed: "Couldn’t delete the record",
    deleteTitle: "Delete this record?",
    deleted: "Record deleted",
  },
  validation: {
    addressEmpty: "Enter at least a street, city, postal code or country.",
    emailInvalid: "Enter an address like name@example.com.",
    emailRequired: "Enter an email address.",
    phoneRequired: "Enter a phone number.",
    phoneShort: "A phone number needs at least three digits.",
    websiteSpaces: "A website address can’t contain spaces.",
  },
};

const contactMethodsRecord = {
  deleteFailed: "Couldn’t delete the record",
  deleteTitle: "Delete this record?",
  deleted: "Record deleted",
};

const contactMethodsAddressItem = (type: string) =>
  type ? `${type} address` : "postal address";

/**
 * Saves one child record: the change shows at once and the editor closes;
 * FileMaker follows, and a refusal rolls it back with a toast.
 */
const useSave = (
  save: () => Transaction,
  failure: string,
  onDone: () => void
) => ({
  isPending: false,
  mutate: () => {
    const transaction = save();
    onDone();
    void track(transaction, { failure });
  },
});

const InlineActions = ({
  onCancel,
  saving,
}: {
  onCancel: () => void;
  saving: boolean;
}) => (
  <div className="flex justify-end gap-2">
    <Button onClick={onCancel} size="sm" type="button" variant="ghost">
      Cancel
    </Button>
    <Button disabled={saving} size="sm" type="submit">
      {saving ? <Spinner data-icon="inline-start" /> : null}
      Save
    </Button>
  </div>
);

interface SimpleEditorProps {
  label: string;
  typeLabel: string;
  inputType: "email" | "tel";
  valueList: ValueListName;
  initialType: string;
  initialValue: string;
  validate: (value: string) => string | undefined;
  onSave: (type: string, value: string) => Transaction;
  onCancel: () => void;
  /** The toast when FileMaker refuses the save. */
  failure: string;
}

/** Type and value on one line: the editor for a phone number or an email. */
const SimpleEditor = ({
  failure,
  initialType,
  initialValue,
  inputType,
  label,
  onCancel,
  onSave,
  typeLabel,
  validate,
  valueList,
}: SimpleEditorProps) => {
  const [type, setType] = useState(initialType);
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string>();
  const types = useValueList(valueList, type);
  const save = useSave(() => onSave(type, value.trim()), failure, onCancel);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validate(value);
    setError(found);
    if (!found) {
      save.mutate();
    }
  };

  return (
    <form
      className="bg-muted/40 flex flex-col gap-3 rounded-lg border p-3"
      noValidate
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-[8rem_1fr]">
        <ChoiceSelect
          label={typeLabel}
          onChange={setType}
          options={types}
          value={type}
        />
        <TextField
          autoFocus
          error={error}
          inputMode={inputType}
          label={label}
          onChange={(next) => {
            setValue(next);
            setError(undefined);
          }}
          type={inputType}
          value={value}
        />
      </div>
      <InlineActions onCancel={onCancel} saving={save.isPending} />
    </form>
  );
};

const EMPTY_ADDRESS: AddressInput = {
  "Address Line 1": "",
  "Address Line 2": "",
  City: "",
  Country: "",
  "Postal Code": "",
  State: "",
  Type: "Work",
};

const AddressEditor = ({
  contactKey,
  onCancel,
  record,
}: {
  contactKey: string;
  record?: AddressItem;
  onCancel: () => void;
}) => {
  const [values, setValues] = useState<AddressInput>(() =>
    record
      ? {
          "Address Line 1": record["Address Line 1"],
          "Address Line 2": record["Address Line 2"],
          City: record.City,
          Country: record.Country,
          // A number field; it keeps a postal code exactly as typed.
          "Postal Code": String(record["Postal Code"]),
          State: record.State,
          Type: record.Type,
        }
      : EMPTY_ADDRESS
  );
  const [error, setError] = useState<string>();
  const types = useValueList("Address Type", values.Type);
  const save = useSave(
    () =>
      saveAddress(
        contactKey,
        Object.fromEntries(
          Object.entries(values).map(([key, value]) => [
            key,
            String(value).trim(),
          ])
        ) as AddressInput,
        record
      ),
    "Couldn’t save the address",
    onCancel
  );
  const set = (name: keyof AddressInput) => (value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    setError(undefined);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = validateAddress(values);
    setError(found);
    if (!found) {
      save.mutate();
    }
  };

  return (
    <form
      className="bg-muted/40 flex flex-col gap-3 rounded-lg border p-3"
      noValidate
      onSubmit={handleSubmit}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <ChoiceSelect
          label="Address type"
          onChange={set("Type")}
          options={types}
          value={values.Type}
        />
        <div className="hidden sm:block" />
        <TextField
          autoFocus
          className="sm:col-span-2"
          error={error}
          label="Street"
          onChange={set("Address Line 1")}
          value={values["Address Line 1"]}
        />
        <TextField
          className="sm:col-span-2"
          label="Address line 2"
          onChange={set("Address Line 2")}
          value={values["Address Line 2"]}
        />
        <TextField label="City" onChange={set("City")} value={values.City} />
        <TextField
          label="State or region"
          onChange={set("State")}
          value={values.State}
        />
        <TextField
          label="Postal code"
          onChange={set("Postal Code")}
          value={String(values["Postal Code"])}
        />
        <TextField
          label="Country"
          onChange={set("Country")}
          value={values.Country}
        />
      </div>
      <InlineActions onCancel={onCancel} saving={save.isPending} />
    </form>
  );
};

const copy = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Copied", { description: text });
  } catch {
    // Some web viewers refuse clipboard access; say so rather than fail quietly.
    toast.error("Couldn’t copy in this window");
  }
};

const MethodRow = ({
  children,
  copyText,
  icon,
  label,
  onDelete,
  onEdit,
  type,
}: {
  icon: ReactNode;
  type: string;
  label: string;
  children: ReactNode;
  copyText?: string;
  onEdit: () => void;
  onDelete: () => void;
}) => (
  <li className="group flex items-start gap-3 py-2">
    <span aria-hidden className="text-muted-foreground mt-0.5">
      {icon}
    </span>
    <div className="min-w-0 flex-1">
      <div className="min-w-0 text-sm [overflow-wrap:anywhere]">{children}</div>
      <div className="text-muted-foreground text-xs">{type || "—"}</div>
    </div>
    <div className="flex shrink-0 gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
      {copyText ? (
        <Button
          aria-label={`Copy ${label}`}
          onClick={() => copy(copyText)}
          size="icon-sm"
          variant="ghost"
        >
          <CopyIcon />
        </Button>
      ) : null}
      <Button
        aria-label={`Edit ${label}`}
        onClick={onEdit}
        size="icon-sm"
        variant="ghost"
      >
        <PencilIcon />
      </Button>
      <Button
        aria-label={`Delete ${label}`}
        onClick={onDelete}
        size="icon-sm"
        variant="ghost"
      >
        <Trash2Icon />
      </Button>
    </div>
  </li>
);

const SectionHeading = ({
  addLabel,
  adding,
  children,
  onAdd,
}: {
  children: string;
  adding: boolean;
  /** The add button's accessible name: "Add address". */
  addLabel: string;
  onAdd: () => void;
}) => (
  <div className="flex items-center justify-between">
    <h3 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
      {children}
    </h3>
    {adding ? null : (
      <Button
        aria-label={addLabel}
        onClick={onAdd}
        size="icon-sm"
        variant="ghost"
      >
        <PlusIcon />
      </Button>
    )}
  </div>
);

/** What is open for editing: nothing, a new record of a kind, or one record. */
type Editing =
  | { kind: "address" | "email" | "phone"; recordId?: string }
  | undefined;

type Deleting =
  | { kind: "phone"; record: PhoneItem }
  | { kind: "email"; record: EmailItem }
  | { kind: "address"; record: AddressItem }
  | undefined;

const describeDeleting = (deleting: NonNullable<Deleting>): string => {
  switch (deleting.kind) {
    case "phone": {
      return deleting.record.Number;
    }
    case "email": {
      return deleting.record.Address;
    }
    default: {
      return addressLines(deleting.record).join(", ");
    }
  }
};

/**
 * A contact's phone numbers, email addresses and postal addresses, each added,
 * edited and deleted in place. Types come from the file's value lists.
 */
export const ContactMethodsEditor = ({
  contactKey,
  methods,
}: {
  contactKey: string;
  methods: ContactMethods;
}) => {
  const [editing, setEditing] = useState<Editing>();
  const [deleting, setDeleting, deleteDialog] =
    useDeleteTarget<NonNullable<Deleting>>();
  const close = () => setEditing(undefined);
  const isEditing = (kind: NonNullable<Editing>["kind"], recordId?: string) =>
    editing?.kind === kind && editing.recordId === recordId;
  const deleteCopy = deleting
    ? contactMethods[deleting.kind]
    : contactMethodsRecord;

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-1" aria-label="Phone numbers">
        <SectionHeading
          adding={isEditing("phone")}
          addLabel="Add phone"
          onAdd={() => setEditing({ kind: "phone" })}
        >
          Phones
        </SectionHeading>
        <ul className="flex flex-col">
          {methods.phones.map((phone) =>
            isEditing("phone", phone.recordId) ? (
              <li key={phone.recordId}>
                <SimpleEditor
                  initialType={phone.Type}
                  initialValue={phone.Number}
                  inputType="tel"
                  label="Phone"
                  typeLabel="Phone type"
                  onCancel={close}
                  onSave={(Type, Number) =>
                    savePhone(contactKey, { Number, Type }, phone)
                  }
                  validate={validatePhone}
                  valueList="Phone Type"
                  failure="Couldn’t save the phone number"
                />
              </li>
            ) : (
              <MethodRow
                copyText={phone.Number}
                icon={<PhoneIcon className="size-4" />}
                key={phone.recordId}
                label={`phone ${phone.Number}`}
                onDelete={() => setDeleting({ kind: "phone", record: phone })}
                onEdit={() =>
                  setEditing({ kind: "phone", recordId: phone.recordId })
                }
                type={phone.Type}
              >
                <a
                  className="tabular-nums hover:underline"
                  href={telHref(phone.Number)}
                >
                  {phone.Number}
                </a>
              </MethodRow>
            )
          )}
        </ul>
        {isEditing("phone") ? (
          <SimpleEditor
            initialType="Mobile"
            initialValue=""
            inputType="tel"
            label="Phone"
            typeLabel="Phone type"
            onCancel={close}
            onSave={(Type, Number) => savePhone(contactKey, { Number, Type })}
            validate={validatePhone}
            valueList="Phone Type"
            failure="Couldn’t save the phone number"
          />
        ) : null}
        {methods.phones.length === 0 && !isEditing("phone") ? (
          <p className="text-muted-foreground text-sm">No phone numbers.</p>
        ) : null}
      </section>

      <section className="flex flex-col gap-1" aria-label="Email addresses">
        <SectionHeading
          adding={isEditing("email")}
          addLabel="Add email"
          onAdd={() => setEditing({ kind: "email" })}
        >
          Emails
        </SectionHeading>
        <ul className="flex flex-col">
          {methods.emails.map((email) =>
            isEditing("email", email.recordId) ? (
              <li key={email.recordId}>
                <SimpleEditor
                  initialType={email.Type}
                  initialValue={email.Address}
                  inputType="email"
                  label="Email"
                  typeLabel="Email type"
                  onCancel={close}
                  onSave={(Type, Address) =>
                    saveEmail(contactKey, { Address, Type }, email)
                  }
                  validate={validateEmail}
                  valueList="Email Type"
                  failure="Couldn’t save the email address"
                />
              </li>
            ) : (
              <MethodRow
                copyText={email.Address}
                icon={<MailIcon className="size-4" />}
                key={email.recordId}
                label={`email ${email.Address}`}
                onDelete={() => setDeleting({ kind: "email", record: email })}
                onEdit={() =>
                  setEditing({ kind: "email", recordId: email.recordId })
                }
                type={email.Type}
              >
                <a className="hover:underline" href={`mailto:${email.Address}`}>
                  {email.Address}
                </a>
              </MethodRow>
            )
          )}
        </ul>
        {isEditing("email") ? (
          <SimpleEditor
            initialType="Work"
            initialValue=""
            inputType="email"
            label="Email"
            typeLabel="Email type"
            onCancel={close}
            onSave={(Type, Address) => saveEmail(contactKey, { Address, Type })}
            validate={validateEmail}
            valueList="Email Type"
            failure="Couldn’t save the email address"
          />
        ) : null}
        {methods.emails.length === 0 && !isEditing("email") ? (
          <p className="text-muted-foreground text-sm">No email addresses.</p>
        ) : null}
      </section>

      <section className="flex flex-col gap-1" aria-label="Addresses">
        <SectionHeading
          adding={isEditing("address")}
          addLabel="Add address"
          onAdd={() => setEditing({ kind: "address" })}
        >
          Addresses
        </SectionHeading>
        <ul className="flex flex-col">
          {methods.addresses.map((address) =>
            isEditing("address", address.recordId) ? (
              <li key={address.recordId}>
                <AddressEditor
                  contactKey={contactKey}
                  onCancel={close}
                  record={address}
                />
              </li>
            ) : (
              <MethodRow
                copyText={addressLines(address).join("\n")}
                icon={<MapPinIcon className="size-4" />}
                key={address.recordId}
                label={contactMethodsAddressItem(
                  address.Type.toLocaleLowerCase("en-US")
                )}
                onDelete={() =>
                  setDeleting({ kind: "address", record: address })
                }
                onEdit={() =>
                  setEditing({ kind: "address", recordId: address.recordId })
                }
                type={address.Type}
              >
                <address className="whitespace-normal not-italic">
                  {addressLines(address).map((line) => (
                    <span className="block" key={line}>
                      {line}
                    </span>
                  ))}
                </address>
              </MethodRow>
            )
          )}
        </ul>
        {isEditing("address") ? (
          <AddressEditor contactKey={contactKey} onCancel={close} />
        ) : null}
        {methods.addresses.length === 0 && !isEditing("address") ? (
          <p className="text-muted-foreground text-sm">No addresses.</p>
        ) : null}
      </section>

      <ConfirmDeleteDialog
        confirmLabel="Delete"
        description={deleting ? describeDeleting(deleting) : ""}
        failure={deleteCopy.deleteFailed}
        onConfirm={() => {
          if (!deleting) {
            return;
          }
          switch (deleting.kind) {
            case "phone": {
              return deletePhone(deleting.record);
            }
            case "email": {
              return deleteEmail(deleting.record);
            }
            default: {
              return deleteAddress(deleting.record);
            }
          }
        }}
        {...deleteDialog}
        success={deleteCopy.deleted}
        title={deleteCopy.deleteTitle}
      />
    </div>
  );
};
