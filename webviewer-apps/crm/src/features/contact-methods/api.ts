import { eq, useLiveQuery } from "@tanstack/react-db";

import {
  addressesCollection,
  emailsCollection,
  phonesCollection,
} from "@/data/collections";
import type { AddressItem, EmailItem, PhoneItem } from "@/data/items";

export type { AddressItem, EmailItem, PhoneItem } from "@/data/items";
export type { AddressInput } from "@/data/mutations";

export interface ContactMethods {
  phones: PhoneItem[];
  emails: EmailItem[];
  addresses: AddressItem[];
}

/**
 * One contact's phone numbers, email addresses and postal addresses, oldest
 * first so the first one added stays on top. All three are eager
 * collections, so this is instant once the app has loaded.
 */
export const useContactMethods = (contactKey: string) => {
  const phones = useLiveQuery({
    query: (q) =>
      q
        .from({ row: phonesCollection })
        .where(({ row }) => eq(row.ForeignKey, contactKey))
        .orderBy(({ row }) => row.createdIso, "asc"),
  });
  const emails = useLiveQuery({
    query: (q) =>
      q
        .from({ row: emailsCollection })
        .where(({ row }) => eq(row.ForeignKey, contactKey))
        .orderBy(({ row }) => row.createdIso, "asc"),
  });
  const addresses = useLiveQuery({
    query: (q) =>
      q
        .from({ row: addressesCollection })
        .where(({ row }) => eq(row.ForeignKey, contactKey))
        .orderBy(({ row }) => row.createdIso, "asc"),
  });
  const isLoading = phones.isLoading || emails.isLoading || addresses.isLoading;
  return {
    isLoading,
    methods: isLoading
      ? undefined
      : {
          addresses: addresses.data ?? [],
          emails: emails.data ?? [],
          phones: phones.data ?? [],
        },
  };
};
