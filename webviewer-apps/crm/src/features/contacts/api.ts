import {
  and,
  concat,
  eq,
  ilike,
  inArray,
  lower,
  not,
  or,
  useLiveQuery,
} from "@tanstack/react-db";

import {
  contactsCollection,
  emailsCollection,
  phonesCollection,
} from "@/data/collections";
import { inNameOrder } from "@/lib/names";
import type { NameStyle } from "@/lib/names";

import { contactName } from "./contact-name";

/**
 * Contacts are an eager collection (src/data/collections.ts), so every
 * search, filter, sort and page here is a live query over rows already in
 * memory: typing in the search box asks FileMaker for nothing.
 */

export const CONTACT_SORTS = {
  company: "Company",
  created: "createdIso",
  name: "Last Name",
  updated: "modifiedIso",
} as const;

export type ContactSort = keyof typeof CONTACT_SORTS;
export type SortDirection = "asc" | "desc";

export interface ContactFilters {
  q?: string;
  status?: string;
  company?: string;
  sort: ContactSort;
  dir: SortDirection;
  page: number;
}

export const CONTACTS_PAGE_SIZE = 25;

const WHITESPACE = /\s+/u;
const NOT_DIGIT = /\D/gu;
const PHONE_LIKE = /^[\d\s().+-]+$/u;
/** Fewer digits than this match half the phone book. */
const MIN_PHONE_DIGITS = 3;

/** A case-insensitive "contains" pattern. */
export const containsPattern = (text: string) => `%${text.trim()}%`;

/**
 * A phone pattern that ignores formatting: `5550132` becomes
 * `%5%5%5%0%1%3%2%`, so it matches `(555) 013-2` and `+1 555 0132` alike.
 * Undefined when the text is not a phone number.
 */
export const phonePattern = (text: string): string | undefined => {
  const trimmed = text.trim();
  if (!PHONE_LIKE.test(trimmed)) {
    return undefined;
  }
  const digits = trimmed.replaceAll(NOT_DIGIT, "");
  if (digits.length < MIN_PHONE_DIGITS) {
    return undefined;
  }
  return `%${[...digits].join("%")}%`;
};

/**
 * "ada love" as first-name and last-name parts, when there are two words or
 * more, read in the language's name order: "田中 健一" is last name 田中.
 */
export const nameParts = (
  text: string,
  style?: NameStyle
): { first: string; last: string } | undefined => {
  const [lead, ...rest] = text.trim().split(WHITESPACE);
  if (!lead || rest.length === 0) {
    return undefined;
  }
  const [first, last] = inNameOrder(lead, rest.join(" "), style);
  return { first, last };
};

/** The contacts whose phones or emails match a search, by contact key. */
const useMethodMatches = (text: string): string[] => {
  const phone = phonePattern(text) ?? containsPattern(text);
  const { data: phones } = useLiveQuery({
    query: (q) =>
      text
        ? q
            .from({ phone: phonesCollection })
            .where(({ phone: row }) => ilike(row.Number, phone))
            .select(({ phone: row }) => ({ key: row.ForeignKey }))
        : undefined,
  });
  const { data: emails } = useLiveQuery({
    query: (q) =>
      text
        ? q
            .from({ email: emailsCollection })
            .where(({ email: row }) =>
              ilike(row.Address, containsPattern(text))
            )
            .select(({ email: row }) => ({ key: row.ForeignKey }))
        : undefined,
  });
  return [
    ...new Set([...(phones ?? []), ...(emails ?? [])].map((hit) => hit.key)),
  ];
};

/**
 * The contacts list: filtered, searched and sorted as a live query, so it
 * answers every keystroke and every write at once. Paging is a slice of the
 * result, which also gives the total.
 */
export const useContactList = (filters: ContactFilters) => {
  const text = filters.q?.trim() ?? "";
  const methodKeys = useMethodMatches(text);
  const parts = nameParts(text);
  const { data, isError, isLoading } = useLiveQuery({
    query: (q) => {
      let query = q.from({ contact: contactsCollection });
      if (filters.status) {
        const { status } = filters;
        query = query.where(({ contact }) => eq(contact.Status, status));
      }
      if (filters.company) {
        const { company } = filters;
        query = query.where(({ contact }) => eq(contact.Company, company));
      }
      if (text) {
        const pattern = containsPattern(text);
        query = query.where(({ contact }) =>
          or(
            ilike(contact["First Name"], pattern),
            ilike(contact["Last Name"], pattern),
            // A name written as one word (김서연, 刘建华), typed whole.
            ilike(
              concat(
                ...inNameOrder(contact["First Name"], contact["Last Name"])
              ),
              pattern
            ),
            ilike(contact.Company, pattern),
            ilike(contact["Job Title"], pattern),
            inArray(contact.PrimaryKey, methodKeys),
            ...(parts
              ? [
                  and(
                    ilike(contact["First Name"], containsPattern(parts.first)),
                    ilike(contact["Last Name"], containsPattern(parts.last))
                  ),
                ]
              : [])
          )
        );
      }
      const { dir } = filters;
      if (filters.sort === "name") {
        return query
          .orderBy(({ contact }) => lower(contact["Last Name"]), dir)
          .orderBy(({ contact }) => lower(contact["First Name"]), dir);
      }
      let sorted;
      if (filters.sort === "company") {
        sorted = query.orderBy(({ contact }) => lower(contact.Company), dir);
      } else if (filters.sort === "created") {
        sorted = query.orderBy(({ contact }) => contact.createdIso, dir);
      } else {
        sorted = query.orderBy(({ contact }) => contact.modifiedIso, dir);
      }
      // A stable tiebreak, so paging never repeats or skips a contact.
      return sorted
        .orderBy(({ contact }) => lower(contact["Last Name"]), "asc")
        .orderBy(({ contact }) => lower(contact["First Name"]), "asc");
    },
  });
  const rows = data ?? [];
  const start = (filters.page - 1) * CONTACTS_PAGE_SIZE;
  return {
    error: contactsCollection.utils.lastError,
    isError,
    isLoading,
    records: rows.slice(start, start + CONTACTS_PAGE_SIZE),
    /** Load everything again, after FileMaker could not answer. */
    retry: () => contactsCollection.utils.refetch(),
    total: rows.length,
  };
};

/** Last contacted and open pipeline, for one row of the contacts list. */
export interface ContactActivitySummary {
  /** `YYYY-MM-DD` of the latest completed activity, if any. */
  lastContacted?: string;
  openDeals: number;
  openValue: number;
}

/** One contact by its FileMaker record id, as the route names it. */
export const useContact = (recordId: string) =>
  useLiveQuery({
    query: (q) =>
      q
        .from({ contact: contactsCollection })
        .where(({ contact }) => eq(contact.recordId, recordId))
        .findOne(),
  });

/** Every company name in use, for filters and suggestions. */
export const useCompanyNames = (): string[] => {
  const { data } = useLiveQuery({
    query: (q) =>
      q
        .from({ contact: contactsCollection })
        .where(({ contact }) => not(eq(contact.Company, "")))
        .select(({ contact }) => ({ name: contact.Company }))
        .distinct()
        .orderBy(({ contact }) => lower(contact.Company), "asc"),
  });
  return (data ?? []).map((row) => row.name);
};

/** Quick lookups for the command palette and the contact pickers. */
export const useContactSearch = (text: string, limit = 8) => {
  const trimmed = text.trim();
  const methodKeys = useMethodMatches(trimmed);
  const { data } = useLiveQuery({
    query: (q) => {
      const base = q.from({ contact: contactsCollection });
      const pattern = containsPattern(trimmed);
      const filtered = trimmed
        ? base.where(({ contact }) =>
            or(
              ilike(contact["First Name"], pattern),
              ilike(contact["Last Name"], pattern),
              ilike(
                concat(
                  ...inNameOrder(contact["First Name"], contact["Last Name"])
                ),
                pattern
              ),
              ilike(contact.Company, pattern),
              inArray(contact.PrimaryKey, methodKeys)
            )
          )
        : base;
      return filtered
        .orderBy(({ contact }) => lower(contact["Last Name"]), "asc")
        .orderBy(({ contact }) => lower(contact["First Name"]), "asc")
        .limit(limit);
    },
  });
  return data ?? [];
};

/**
 * The contact already using this email address, if any. Addresses are
 * compared whole and without regard to case, as mail servers treat them.
 * Emails are an eager collection, so this asks FileMaker nothing.
 */
export const findEmailOwner = (
  address: string,
  exceptContactKey?: string
): string | undefined => {
  const wanted = address.trim().toLowerCase();
  if (!wanted) {
    return undefined;
  }
  const owner = emailsCollection.toArray.find(
    (email) =>
      email.ForeignKey !== exceptContactKey &&
      email.Address.trim().toLowerCase() === wanted
  );
  if (!owner) {
    return undefined;
  }
  const contact = contactsCollection.get(owner.ForeignKey);
  return contact ? contactName(contact) : "another contact";
};

export type { ContactItem } from "@/data/items";
