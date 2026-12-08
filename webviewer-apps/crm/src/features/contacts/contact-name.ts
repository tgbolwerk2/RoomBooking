import type { TContacts } from "@/config/schemas/filemaker/Contacts";
import { fullName, nameInitials } from "@/lib/names";
import type { NameStyle } from "@/lib/names";

type NameFields = Pick<TContacts, "Company" | "First Name" | "Last Name">;

/**
 * How a contact is named everywhere: first and last name in the language's
 * order, else the company, so a record for "Acme Ltd, accounts desk" still
 * reads as something.
 */
export const contactName = (fields: Partial<NameFields>): string =>
  fullName(fields["First Name"], fields["Last Name"]) ||
  fields.Company?.trim() ||
  "Unnamed contact";

/**
 * A title before the name ("Ms. Nancy Davolio") or after it ("刘建华女士"), as
 * pieces so the title can be styled apart. Each place is a function of the
 * title and the name.
 */
const TITLE_PLACES = {
  "title-after": (title: string, name: string) => ({
    after: title,
    before: "",
    name,
  }),
  "title-before": (title: string, name: string) => ({
    after: "",
    before: title,
    name,
  }),
} as const;

/**
 * Where a language puts a title, or "none" where business use doesn't put
 * one with a name (Japanese, Korean): the form doesn't ask for it, a stored
 * title isn't shown, and the honorific (様, 님) always is.
 */
type TitlePosition = keyof typeof TITLE_PLACES | "none";

/** Whether the contact form asks for a title in this language. */
export const showsTitle = (
  titlePosition: TitlePosition = "title-before"
): boolean => titlePosition !== "none";

/** This language's heading style, from `locale`. */
const HEADING_STYLE: { honorific: string; titlePosition: TitlePosition } = {
  honorific: "",
  titlePosition: "title-before",
};

/**
 * A contact's name for the heading of their page: with their title where the
 * language puts it, and the language's honorific (such as 様) after a
 * person's name. A company stands alone.
 */
export const contactDisplayName = (
  fields: Partial<NameFields & Pick<TContacts, "Title">>,
  style: {
    honorific: string;
    titlePosition: TitlePosition;
    names?: NameStyle;
  } = HEADING_STYLE
): { before: string; name: string; after: string } => {
  const person = fullName(
    fields["First Name"],
    fields["Last Name"],
    style.names
  );
  if (!person) {
    return { after: "", before: "", name: contactName(fields) };
  }
  const title = fields.Title?.trim() ?? "";
  if (title && style.titlePosition !== "none") {
    return TITLE_PLACES[style.titlePosition](title, person);
  }
  return { after: style.honorific, before: "", name: person };
};

const STATUS_LABELS: Partial<Record<string, string>> = {
  Customer: "Customer",
  Inactive: "Inactive",
  Lead: "Lead",
  Partner: "Partner",
  Prospect: "Prospect",
};

/** How a stored contact status reads on screen. */
export const statusLabel = (status: string): string =>
  STATUS_LABELS[status] ?? status;

/** Up to two letters for an avatar: the initials in name order. */
export const contactInitials = (fields: Partial<NameFields>): string =>
  nameInitials(fields["First Name"], fields["Last Name"]) ||
  contactName(fields).slice(0, 1).toLocaleUpperCase("en-US");

/** "Head of Operations at Northwind", or whichever half is known. */
export const contactRole = (
  fields: Partial<Pick<TContacts, "Company" | "Job Title">>
): string => {
  const title = fields["Job Title"]?.trim();
  const company = fields.Company?.trim();
  if (title && company) {
    return `${title} at ${company}`;
  }
  return title || company || "";
};
