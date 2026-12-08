import type { clientTypes } from "@adk/fmdapi";
import { queryCollectionOptions } from "@tanstack/query-db-collection";
import { createCollection } from "@tanstack/react-db";

import type { ZActivity } from "@/config/schemas/filemaker/Activity";
import type { ZAddresses } from "@/config/schemas/filemaker/Addresses";
import type { ZContacts } from "@/config/schemas/filemaker/Contacts";
import type { ZDeal } from "@/config/schemas/filemaker/Deal";
import type { ZEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import type { ZPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";

import { loadActivities, patchActivities } from "./activity-sync";
import { afterActivityWrite } from "./freshness";
import {
  toActivityItem,
  toAddressItem,
  toContactItem,
  toDealItem,
  toEmailItem,
  toPhoneItem,
} from "./items";
import type {
  ActivityItem,
  AddressItem,
  ContactItem,
  DealItem,
  EmailItem,
  PhoneItem,
} from "./items";
import type { EagerScopes } from "./page-loads";
import { createAndRead, deleteRecords, updateAndRead } from "./persistence";
import type { Mutation } from "./persistence";
import { queryClient } from "./query-client";
import { loadRecords } from "./records";
import type { CrmTable } from "./save-changes";

/**
 * # The CRM's client-side data model
 *
 * One TanStack DB collection per FileMaker table the app uses, each on the
 * app's QueryClient, keyed by the table's own key (`PrimaryKey`, or `ID` on
 * the two CRM tables), with the FileMaker `recordId` kept on every item.
 *
 * - **Eager:** contacts, phones, emails, addresses and deals. A contact book
 *   is bounded (a few thousand people, each with a few phones and emails),
 *   and FileMaker answers one call at a time, at about a second a call. So
 *   all five load together in ONE call to `Get CRM Records ( limit )`, and
 *   every list, search, sort, page, rollup and join over them is a live query
 *   with no further call. Writes reconcile from FileMaker's answer straight
 *   into the synced rows, without a refetch.
 * - **On-demand:** activities, the one table that grows without bound. Each
 *   live query over it asks for a bounded subset (one contact, one company,
 *   open plans, a dated window of history), which `activity-sync.ts` turns
 *   into one FileMaker call: a page script where one already gathers that
 *   subset, otherwise a find.
 *
 * See templates/crm/README.md, "Data layer".
 */

/** Eager collections change only through the app, so never refetch on a timer or focus. */
const EAGER = {
  refetchOnMount: false,
  refetchOnReconnect: false,
  refetchOnWindowFocus: false,
  staleTime: Number.POSITIVE_INFINITY,
} as const;

/** Fields the app writes, per table. The rest are keys, calculations, timestamps or related. */
export const CONTACT_FIELDS = [
  "Company",
  "First Name",
  "Job Title",
  "Last Name",
  "Status",
  "Title",
  "Website",
] as const;
export const PHONE_FIELDS = ["ForeignKey", "Number", "Type"] as const;
export const EMAIL_FIELDS = ["Address", "ForeignKey", "Type"] as const;
export const ADDRESS_FIELDS = [
  "Address Line 1",
  "Address Line 2",
  "City",
  "Country",
  "ForeignKey",
  "Postal Code",
  "State",
  "Type",
] as const;
export const DEAL_FIELDS = [
  "Amount",
  "BoardPosition",
  "Date_Closed",
  "Date_ExpectedClose",
  "ID_Contact",
  "Name",
  "Notes",
  "Stage",
] as const;
export const ACTIVITY_FIELDS = [
  "Date_Activity",
  "Date_Completed",
  "Done",
  "ID_Contact",
  "ID_Deal",
  "Notes",
  "Subject",
  "Type",
] as const;

/** The direct-write utilities an eager handler reconciles through. */
interface SyncedWriter<TItem> {
  utils: {
    writeUpsert: (items: Partial<TItem>[]) => Promise<void>;
    writeDelete: (keys: string[]) => Promise<void>;
  };
}

/**
 * Persistence for an eager collection: each transaction is one call to the
 * `Save CRM Changes` script (save-changes.ts), whose answer carries the saved
 * records; that answer goes into the synced rows, so a computed field never
 * flickers through a refetch.
 *
 * The handlers need the collection they belong to, which does not exist yet
 * when its options are built, so `bind` hands it over once created.
 */
const eagerHandlers = <TItem extends object, T extends clientTypes.FieldData>(
  table: CrmTable,
  fields: readonly string[],
  toItem: (record: clientTypes.FMRecord<T>) => TItem
) => {
  let synced: SyncedWriter<TItem> | undefined;
  const writer = () => {
    if (!synced) {
      throw new Error("A collection's handlers ran before it was created.");
    }
    return synced;
  };
  interface Params {
    transaction: { mutations: Mutation<TItem>[] };
  }
  return {
    bind: (collection: SyncedWriter<TItem>) => {
      synced = collection;
    },
    handlers: {
      onDelete: async ({ transaction }: Params) => {
        await deleteRecords(table, transaction.mutations);
        // Not awaited: a direct write commits after this transaction does.
        void writer().utils.writeDelete(
          transaction.mutations.map((mutation) => String(mutation.key))
        );
        return { refetch: false };
      },
      onInsert: async ({ transaction }: Params) => {
        const records = await createAndRead<TItem, T>(
          table,
          transaction.mutations,
          fields
        );
        void writer().utils.writeUpsert(records.map(toItem));
        return { refetch: false };
      },
      onUpdate: async ({ transaction }: Params) => {
        const records = await updateAndRead<TItem, T>(
          table,
          transaction.mutations,
          fields
        );
        void writer().utils.writeUpsert(records.map(toItem));
        return { refetch: false };
      },
    },
  };
};

const contactsPersistence = eagerHandlers<
  ContactItem,
  typeof ZContacts._output
>("Contacts", CONTACT_FIELDS, toContactItem);

export const contactsCollection = createCollection(
  queryCollectionOptions({
    ...EAGER,
    ...contactsPersistence.handlers,
    getKey: (item: ContactItem) => item.PrimaryKey,
    id: "contacts",
    queryClient,
    queryFn: async () => {
      const records = await loadRecords();
      return records.contacts;
    },
    queryKey: ["crm", "contacts"],
  })
);
contactsPersistence.bind(contactsCollection);

const phonesPersistence = eagerHandlers<
  PhoneItem,
  typeof ZPhoneNumbers._output
>("Phone Numbers", PHONE_FIELDS, toPhoneItem);

export const phonesCollection = createCollection(
  queryCollectionOptions({
    ...EAGER,
    ...phonesPersistence.handlers,
    getKey: (item: PhoneItem) => item.PrimaryKey,
    id: "phones",
    queryClient,
    queryFn: async () => {
      const records = await loadRecords();
      return records.phones;
    },
    queryKey: ["crm", "phones"],
  })
);
phonesPersistence.bind(phonesCollection);

const emailsPersistence = eagerHandlers<
  EmailItem,
  typeof ZEmailAddresses._output
>("Email Addresses", EMAIL_FIELDS, toEmailItem);

export const emailsCollection = createCollection(
  queryCollectionOptions({
    ...EAGER,
    ...emailsPersistence.handlers,
    getKey: (item: EmailItem) => item.PrimaryKey,
    id: "emails",
    queryClient,
    queryFn: async () => {
      const records = await loadRecords();
      return records.emails;
    },
    queryKey: ["crm", "emails"],
  })
);
emailsPersistence.bind(emailsCollection);

const addressesPersistence = eagerHandlers<
  AddressItem,
  typeof ZAddresses._output
>("Addresses", ADDRESS_FIELDS, toAddressItem);

export const addressesCollection = createCollection(
  queryCollectionOptions({
    ...EAGER,
    ...addressesPersistence.handlers,
    getKey: (item: AddressItem) => item.PrimaryKey,
    id: "addresses",
    queryClient,
    queryFn: async () => {
      const records = await loadRecords();
      return records.addresses;
    },
    queryKey: ["crm", "addresses"],
  })
);
addressesPersistence.bind(addressesCollection);

const dealsPersistence = eagerHandlers<DealItem, typeof ZDeal._output>(
  "Deal",
  DEAL_FIELDS,
  toDealItem
);

export const dealsCollection = createCollection(
  queryCollectionOptions({
    ...EAGER,
    ...dealsPersistence.handlers,
    getKey: (item: DealItem) => item.ID,
    id: "deals",
    queryClient,
    queryFn: async () => {
      const records = await loadRecords();
      return records.deals;
    },
    queryKey: ["crm", "deals"],
  })
);
dealsPersistence.bind(dealsCollection);

/** The eager collections a page script's answer refreshes. */
const eagerScopes = (): EagerScopes => ({
  addresses: addressesCollection,
  contacts: contactsCollection,
  deals: dealsCollection,
  emails: emailsCollection,
  phones: phonesCollection,
});

/**
 * Activities sync on demand. Writes go through `Save CRM Changes` like the
 * others, and FileMaker's answer is patched into the cached subsets
 * (`patchActivities`), with no refetch: the collection's default refetch, and
 * its direct-write helpers, would each ask FileMaker again for every subset
 * on screen.
 */
export const activitiesCollection = createCollection(
  queryCollectionOptions({
    getKey: (item: ActivityItem) => item.ID,
    id: "activities",
    onDelete: async ({ transaction }) => {
      await deleteRecords("Activity", transaction.mutations);
      patchActivities(
        [],
        transaction.mutations.map((m) => String(m.key))
      );
      afterActivityWrite(
        transaction.mutations.map((m) => ({ before: m.original }))
      );
      return { refetch: false };
    },
    onInsert: async ({ transaction }) => {
      const records = await createAndRead<
        ActivityItem,
        typeof ZActivity._output
      >("Activity", transaction.mutations, ACTIVITY_FIELDS);
      const created = records.map(toActivityItem);
      patchActivities(created);
      afterActivityWrite(created.map((after) => ({ after })));
      return { refetch: false };
    },
    onUpdate: async ({ transaction }) => {
      const records = await updateAndRead<
        ActivityItem,
        typeof ZActivity._output
      >("Activity", transaction.mutations, ACTIVITY_FIELDS);
      const updated = records.map(toActivityItem);
      patchActivities(updated);
      afterActivityWrite(
        transaction.mutations.map((m) => ({
          after: updated.find((item) => item.ID === m.original.ID),
          before: m.original,
        }))
      );
      return { refetch: false };
    },
    queryClient,
    queryFn: async (context) =>
      // Lazy, so the eager collections below exist by the first load.
      await loadActivities(context.meta?.loadSubsetOptions, eagerScopes()),
    queryKey: (options) =>
      options.where
        ? ["crm", "activities", JSON.stringify(options.where)]
        : ["crm", "activities"],
    refetchOnWindowFocus: false,
    // A subset seen in the last five minutes renders from cache on return.
    staleTime: 5 * 60_000,
    syncMode: "on-demand",
  })
);

export const EAGER_COLLECTIONS = [
  contactsCollection,
  phonesCollection,
  emailsCollection,
  addressesCollection,
  dealsCollection,
] as const;

/**
 * Load every table again, after the file changed under the app (the sample
 * data loader creates its records in FileMaker, not through the
 * collections). The five eager refetches run together and so share one
 * `Get CRM Records` call.
 */
export const refreshRecords = async () => {
  await Promise.all([
    ...EAGER_COLLECTIONS.map((collection) => collection.utils.refetch()),
    activitiesCollection.utils.refetch(),
  ]);
  afterActivityWrite();
};

/** Wait until the eager tables are loaded; instant once they are. */
export const preloadRecords = async () => {
  await Promise.all(
    EAGER_COLLECTIONS.map((collection) => collection.preload())
  );
};

export type {
  ActivityItem,
  AddressItem,
  ContactItem,
  DealItem,
  EmailItem,
  PhoneItem,
} from "./items";
