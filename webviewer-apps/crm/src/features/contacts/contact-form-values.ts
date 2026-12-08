import type { TContacts } from "@/config/schemas/filemaker/Contacts";
import type { ContactInput, NewContactExtras } from "@/data/mutations";
import {
  validateEmail,
  validatePhone,
  validateWebsite,
} from "@/features/contact-methods/rules";

/** What the form edits: every input as the text a person typed. */
export interface ContactFormValues {
  title: string;
  firstName: string;
  lastName: string;
  company: string;
  jobTitle: string;
  status: string;
  website: string;
  /** New contacts only: a first email address and phone number. */
  email: string;
  emailType: string;
  phone: string;
  phoneType: string;
}

export type ContactFormErrors = Partial<
  Record<keyof ContactFormValues, string>
>;

const text = (value: unknown) => String(value ?? "");

/** New contacts start as leads, with a work email and a mobile number. */
export const DEFAULT_STATUS = "Lead";

export const toFormValues = (
  contact?: TContacts,
  prefill: Partial<ContactFormValues> = {}
): ContactFormValues => ({
  company: text(contact?.Company),
  email: "",
  emailType: "Work",
  firstName: text(contact?.["First Name"]),
  jobTitle: text(contact?.["Job Title"]),
  lastName: text(contact?.["Last Name"]),
  phone: "",
  phoneType: "Mobile",
  status: contact ? text(contact.Status) : DEFAULT_STATUS,
  title: text(contact?.Title),
  website: text(contact?.Website),
  ...prefill,
});

export const validateContactForm = (
  values: ContactFormValues,
  isNew: boolean
): ContactFormErrors => {
  const errors: ContactFormErrors = {};
  const named = [values.firstName, values.lastName, values.company].some(
    (value) => value.trim()
  );
  if (!named) {
    errors.firstName = "Enter a name, or at least a company.";
  }
  errors.website = validateWebsite(values.website);
  if (isNew && values.email.trim()) {
    errors.email = validateEmail(values.email);
  }
  if (isNew && values.phone.trim()) {
    errors.phone = validatePhone(values.phone);
  }
  return Object.fromEntries(
    Object.entries(errors).filter(([, message]) => message !== undefined)
  ) as ContactFormErrors;
};

export const toContactInput = (values: ContactFormValues): ContactInput => ({
  Company: values.company.trim(),
  "First Name": values.firstName.trim(),
  "Job Title": values.jobTitle.trim(),
  "Last Name": values.lastName.trim(),
  Status: values.status.trim(),
  Title: values.title.trim(),
  Website: values.website.trim(),
});

export const toNewContactExtras = (
  values: ContactFormValues
): NewContactExtras => ({
  email: values.email.trim()
    ? { address: values.email.trim(), type: values.emailType }
    : undefined,
  phone: values.phone.trim()
    ? { number: values.phone.trim(), type: values.phoneType }
    : undefined,
});
