import { ZActivity } from "@/config/schemas/filemaker/Activity";
import { ZAddresses } from "@/config/schemas/filemaker/Addresses";
import { ZContacts } from "@/config/schemas/filemaker/Contacts";
import { ZDeal } from "@/config/schemas/filemaker/Deal";
import { ZEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import { ZPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import { callScript, recordsFrom } from "@/lib/fm-script";
import type { DataApiPage } from "@/lib/fm-script";

import {
  isPendingKey,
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
import { queryClient } from "./query-client";

/**
 * The page scripts gather a whole screen in one FileMaker call. The
 * activities in their answer feed the on-demand activities collection, and the
 * rest refresh the eager collections in place, so a page visit also brings
 * that contact or company up to date without a call of its own.
 */

export const CONTACT_PAGE_SCRIPT = "Get Contact Page ( contactKey )";
export const COMPANY_PAGE_SCRIPT = "Get Company Page ( company )";

/** Recent history a company page asks for; it shows the newest dozen. */
export const COMPANY_ACTIVITY_LIMIT = 50;

export interface SyncedCollection<TItem extends object> {
  isReady: () => boolean;
  toArray: (TItem & { $hasPendingWrites?: boolean })[];
  utils: {
    writeBatch: (callback: () => void) => Promise<void>;
    writeUpsert: (items: TItem[]) => Promise<void>;
    writeDelete: (keys: string[]) => Promise<void>;
  };
}

/**
 * Make one scope of an eager collection (a contact's phones, a company's
 * deals) match what FileMaker just said: upsert what it returned, and drop
 * synced rows in the scope it no longer has. Rows with a write in flight are
 * left to that write.
 */
const reconcileScope = <TItem extends object>(
  collection: SyncedCollection<TItem>,
  keyOf: (item: TItem) => string,
  inScope: (item: TItem) => boolean,
  fresh: TItem[]
) => {
  if (!collection.isReady()) {
    // The eager load is still on its way and will bring these rows.
    return;
  }
  const freshKeys = new Set(fresh.map(keyOf));
  const gone = collection.toArray
    .filter(
      (item) =>
        inScope(item) &&
        !item.$hasPendingWrites &&
        !isPendingKey(keyOf(item)) &&
        !freshKeys.has(keyOf(item))
    )
    .map(keyOf);
  void collection.utils.writeBatch(() => {
    if (fresh.length > 0) {
      void collection.utils.writeUpsert(fresh);
    }
    if (gone.length > 0) {
      void collection.utils.writeDelete(gone);
    }
  });
};

/**
 * The eager collections a page answer refreshes. Passed in by
 * collections.ts, which owns them, so this module does not import it back.
 */
export interface EagerScopes {
  contacts: SyncedCollection<ContactItem>;
  phones: SyncedCollection<PhoneItem>;
  emails: SyncedCollection<EmailItem>;
  addresses: SyncedCollection<AddressItem>;
  deals: SyncedCollection<DealItem>;
}

interface ContactPageData {
  contact?: { fieldData?: unknown; recordId?: unknown; modId?: unknown } | null;
  phones?: DataApiPage;
  emails?: DataApiPage;
  addresses?: DataApiPage;
  deals?: DataApiPage;
  activities?: DataApiPage;
}

/**
 * One contact's page in one call: its activities for the activities
 * collection, and its details and deals refreshed in the eager collections.
 * Concurrent asks share the call in flight.
 */
export const loadContactPage = async (
  contactKey: string,
  eager: EagerScopes
): Promise<ActivityItem[]> =>
  await queryClient.fetchQuery({
    queryFn: async () => {
      const data = await callScript<ContactPageData>(CONTACT_PAGE_SCRIPT, {
        contactKey,
      });
      const [contact] = recordsFrom(ZContacts, {
        data: data.contact ? [data.contact] : [],
      });
      const ofContact = (item: { ForeignKey: string }) =>
        item.ForeignKey === contactKey;
      reconcileScope(
        eager.contacts,
        (item) => item.PrimaryKey,
        (item) => item.PrimaryKey === contactKey,
        contact ? [toContactItem(contact)] : []
      );
      reconcileScope(
        eager.phones,
        (item) => item.PrimaryKey,
        ofContact,
        recordsFrom(ZPhoneNumbers, data.phones).map(toPhoneItem)
      );
      reconcileScope(
        eager.emails,
        (item) => item.PrimaryKey,
        ofContact,
        recordsFrom(ZEmailAddresses, data.emails).map(toEmailItem)
      );
      reconcileScope(
        eager.addresses,
        (item) => item.PrimaryKey,
        ofContact,
        recordsFrom(ZAddresses, data.addresses).map(toAddressItem)
      );
      reconcileScope(
        eager.deals,
        (item) => item.ID,
        (item) => item.ID_Contact === contactKey,
        recordsFrom(ZDeal, data.deals).map(toDealItem)
      );
      return recordsFrom(ZActivity, data.activities).map(toActivityItem);
    },
    queryKey: ["crm", "contact-page", contactKey],
    staleTime: 0,
  });

interface CompanyPageData {
  people?: DataApiPage;
  deals?: DataApiPage;
  activities?: DataApiPage;
}

/** One company's recent history, with its people and deals refreshed. */
export const loadCompanyActivities = async (
  company: string,
  eager: EagerScopes
): Promise<ActivityItem[]> =>
  await queryClient.fetchQuery({
    queryFn: async () => {
      const data = await callScript<CompanyPageData>(COMPANY_PAGE_SCRIPT, {
        activityLimit: COMPANY_ACTIVITY_LIMIT,
        company,
      });
      reconcileScope(
        eager.contacts,
        (item) => item.PrimaryKey,
        (item) => item.Company === company,
        recordsFrom(ZContacts, data.people).map(toContactItem)
      );
      reconcileScope(
        eager.deals,
        (item) => item.ID,
        (item) => item["Contacts::Company"] === company,
        recordsFrom(ZDeal, data.deals).map(toDealItem)
      );
      return recordsFrom(ZActivity, data.activities).map(toActivityItem);
    },
    queryKey: ["crm", "company-page", company],
    staleTime: 0,
  });
