import { createOptimisticAction } from "@tanstack/react-db";
import type { Transaction } from "@tanstack/react-db";
import { toast } from "sonner";

import { describeError } from "@/components/query-error";
import { ZActivity } from "@/config/schemas/filemaker/Activity";
import type { TActivity } from "@/config/schemas/filemaker/Activity";
import { ZAddresses } from "@/config/schemas/filemaker/Addresses";
import { ActivityLayout } from "@/config/schemas/filemaker/client";
import { ZContacts } from "@/config/schemas/filemaker/Contacts";
import type { TContacts } from "@/config/schemas/filemaker/Contacts";
import { ZDeal } from "@/config/schemas/filemaker/Deal";
import type { TDeal } from "@/config/schemas/filemaker/Deal";
import { ZEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import type { TEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import { ZPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import type { TPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import { completion } from "@/features/activities/rules";
import { contactName } from "@/features/contacts/contact-name";
import { STAGE_PROBABILITY, stageChange } from "@/features/deals/stages";
import {
  escapeFindText,
  fileMakerDateToIso,
  toFileMakerDate,
} from "@/lib/filemaker";
import { RecordError } from "@/lib/record-error";

import { patchActivities } from "./activity-sync";
import type { EMAIL_FIELDS, PHONE_FIELDS } from "./collections";
import {
  activitiesCollection,
  addressesCollection,
  CONTACT_FIELDS,
  contactsCollection,
  dealsCollection,
  emailsCollection,
  phonesCollection,
} from "./collections";
import {
  afterActivityWrite,
  afterContactWrite,
  forgetLastContacted,
} from "./freshness";
import {
  dealDates,
  isoNow,
  pendingKey,
  toActivityItem,
  toContactItem,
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
import { fieldsOf, saveChanges, savedRecords } from "./save-changes";
import type { Change } from "./save-changes";

/**
 * Every write the app makes. Each applies its change to the collections at
 * once, so the screen answers the click, then persists to FileMaker; when
 * FileMaker refuses, TanStack DB rolls the change back and `track` says so.
 *
 * Single-record writes go through the collections' own handlers
 * (collections.ts). Writes that touch several records or tables are optimistic
 * actions here: a contact and its first email and phone, a contact deleted
 * with everything FileMaker cascades, a company renamed across its contacts,
 * a deal deleted with its activities unlinked.
 *
 * Either way, a write is ONE call to the `Save CRM Changes` script, which
 * applies it as one FileMaker transaction (save-changes.ts): all of it is
 * saved, or none of it.
 */

/** A blank record of a layout, every field empty, as FileMaker starts one. */
const blank = <T>(schema: { shape: Record<string, unknown> }): T =>
  Object.fromEntries(
    Object.keys(schema.shape).map((field) => [field, ""])
  ) as T;

const today = () => toFileMakerDate(new Date());

/**
 * Report how a write ended. Resolves true when FileMaker took it, false after
 * a rollback, once the toast has said what failed.
 */
export const track = async (
  transaction: Transaction,
  messages: { failure: string; success?: string; description?: string }
): Promise<boolean> => {
  try {
    await transaction.isPersisted.promise;
    if (messages.success) {
      toast.success(messages.success, { description: messages.description });
    }
    return true;
  } catch (error) {
    toast.error(messages.failure, { description: describeError(error) });
    return false;
  }
};

// ---------------------------------------------------------------- contacts

export type ContactInput = Pick<ContactItem, (typeof CONTACT_FIELDS)[number]>;

export interface NewContactExtras {
  email?: { address: string; type: string };
  phone?: { number: string; type: string };
}

const relatedContact = (contact: ContactItem | undefined) => ({
  "Contacts::Company": contact?.Company ?? "",
  "Contacts::First Name": contact?.["First Name"] ?? "",
  "Contacts::Last Name": contact?.["Last Name"] ?? "",
});

/**
 * Add a contact, with a first email address and phone number when given.
 * Resolves to the new contact's record id once FileMaker has created it, or
 * undefined after a rollback.
 */
export const addContact = async (
  values: ContactInput,
  extras: NewContactExtras = {}
): Promise<string | undefined> => {
  const key = pendingKey();
  let recordId: string | undefined;
  const action = createOptimisticAction<null>({
    mutationFn: async () => {
      const changes: Change[] = [
        {
          action: "create",
          fields: fieldsOf(values, CONTACT_FIELDS),
          ref: "contact",
          table: "Contacts",
        },
      ];
      if (extras.email) {
        changes.push({
          action: "create",
          fields: { Address: extras.email.address, Type: extras.email.type },
          links: { ForeignKey: "contact" },
          table: "Email Addresses",
        });
      }
      if (extras.phone) {
        changes.push({
          action: "create",
          fields: { Number: extras.phone.number, Type: extras.phone.type },
          links: { ForeignKey: "contact" },
          table: "Phone Numbers",
        });
      }
      const saved = await saveChanges(changes);
      const [contact] = savedRecords<TContacts>(saved, "Contacts");
      if (!contact) {
        throw new RecordError(
          "not-returned",
          "FileMaker did not return the contact it created."
        );
      }
      ({ recordId } = contact);
      void contactsCollection.utils.writeUpsert(toContactItem(contact));
      const emails = savedRecords<TEmailAddresses>(saved, "Email Addresses");
      if (emails.length > 0) {
        void emailsCollection.utils.writeUpsert(emails.map(toEmailItem));
      }
      const phones = savedRecords<TPhoneNumbers>(saved, "Phone Numbers");
      if (phones.length > 0) {
        void phonesCollection.utils.writeUpsert(phones.map(toPhoneItem));
      }
      afterContactWrite();
    },
    onMutate: () => {
      const stamp = isoNow();
      contactsCollection.insert({
        ...blank<ContactItem>(ZContacts),
        ...values,
        PrimaryKey: key,
        createdIso: stamp,
        modId: "",
        modifiedIso: stamp,
        recordId: "",
      });
      if (extras.email) {
        emailsCollection.insert({
          ...blank<EmailItem>(ZEmailAddresses),
          Address: extras.email.address,
          ForeignKey: key,
          PrimaryKey: pendingKey(),
          Type: extras.email.type,
          createdIso: stamp,
          modId: "",
          recordId: "",
        });
      }
      if (extras.phone) {
        phonesCollection.insert({
          ...blank<PhoneItem>(ZPhoneNumbers),
          ForeignKey: key,
          Number: extras.phone.number,
          PrimaryKey: pendingKey(),
          Type: extras.phone.type,
          createdIso: stamp,
          modId: "",
          recordId: "",
        });
      }
    },
  });
  const saved = await track(action(null), {
    description: contactName(values),
    failure: "Couldn’t add the contact",
    success: "Contact added",
  });
  return saved ? recordId : undefined;
};

/**
 * Save a contact's edits. Its deals show its name and company through a
 * FileMaker relationship, so they change with it, at once and in FileMaker's
 * answer alike.
 */
export const saveContact = (contact: ContactItem, values: ContactInput) => {
  const relatedChange = {
    "Contacts::Company": values.Company,
    "Contacts::First Name": values["First Name"],
    "Contacts::Last Name": values["Last Name"],
  };
  const deals = dealsCollection.toArray.filter(
    (deal) => deal.ID_Contact === contact.PrimaryKey
  );
  const action = createOptimisticAction<null>({
    mutationFn: async () => {
      const saved = await saveChanges([
        {
          action: "update",
          fields: fieldsOf(values, CONTACT_FIELDS),
          key: contact.PrimaryKey,
          table: "Contacts",
        },
      ]);
      const [record] = savedRecords<TContacts>(saved, "Contacts");
      if (record) {
        void contactsCollection.utils.writeUpsert(toContactItem(record));
      }
      if (deals.length > 0) {
        void dealsCollection.utils.writeUpdate(
          deals.map((deal) => ({ ID: deal.ID, ...relatedChange }))
        );
      }
    },
    onMutate: () => {
      contactsCollection.update(contact.PrimaryKey, (draft) => {
        Object.assign(draft, values);
      });
      for (const deal of deals) {
        dealsCollection.update(deal.ID, (draft) => {
          Object.assign(draft, relatedChange);
        });
      }
    },
  });
  return action(null);
};

/**
 * Delete a contact. FileMaker's relationships delete its phones, emails,
 * addresses, deals and activities with it, so they leave the screen with it,
 * and come back together if FileMaker refuses.
 */
export const deleteContact = (contact: ContactItem) => {
  const key = contact.PrimaryKey;
  const owned = {
    activities: activitiesCollection.toArray
      .filter((item) => item.ID_Contact === key)
      .map((item) => item.ID),
    addresses: addressesCollection.toArray
      .filter((item) => item.ForeignKey === key)
      .map((item) => item.PrimaryKey),
    deals: dealsCollection.toArray
      .filter((item) => item.ID_Contact === key)
      .map((item) => item.ID),
    emails: emailsCollection.toArray
      .filter((item) => item.ForeignKey === key)
      .map((item) => item.PrimaryKey),
    phones: phonesCollection.toArray
      .filter((item) => item.ForeignKey === key)
      .map((item) => item.PrimaryKey),
  };
  const action = createOptimisticAction<null>({
    mutationFn: async () => {
      await saveChanges([{ action: "delete", key, table: "Contacts" }]);
      // FileMaker has cascaded; make the synced rows say so.
      void contactsCollection.utils.writeDelete(key);
      for (const [collection, keys] of [
        [phonesCollection, owned.phones],
        [emailsCollection, owned.emails],
        [addressesCollection, owned.addresses],
        [dealsCollection, owned.deals],
      ] as const) {
        if (keys.length > 0) {
          void collection.utils.writeDelete(keys);
        }
      }
      patchActivities([], owned.activities);
      afterContactWrite();
      // Nobody else's last-contacted date moves.
      afterActivityWrite([]);
      forgetLastContacted(key);
    },
    onMutate: () => {
      contactsCollection.delete(key);
      for (const [collection, keys] of [
        [phonesCollection, owned.phones],
        [emailsCollection, owned.emails],
        [addressesCollection, owned.addresses],
        [dealsCollection, owned.deals],
        [activitiesCollection, owned.activities],
      ] as const) {
        if (keys.length > 0) {
          (collection.delete as (keys: string[]) => unknown)(keys);
        }
      }
    },
  });
  return action(null);
};

/**
 * Rename a company on every contact that has it, in one transaction: every
 * contact moves, or none does. The deals' related company follows.
 */
export const renameCompany = (from: string, to: string) => {
  const name = to.trim();
  const contacts = contactsCollection.toArray.filter(
    (contact) => contact.Company === from
  );
  const deals = dealsCollection.toArray.filter(
    (deal) => deal["Contacts::Company"] === from
  );
  // Activities show their contact's company through a relationship. The
  // renamed company's page is asked for before FileMaker has the new name
  // (FileMaker takes calls in order), so the history already in memory is
  // moved across here rather than lost.
  const people = new Set(contacts.map((contact) => contact.PrimaryKey));
  const activities = activitiesCollection.toArray.filter((activity) =>
    people.has(activity.ID_Contact)
  );
  const action = createOptimisticAction<null>({
    mutationFn: async () => {
      const saved = await saveChanges(
        contacts.map((contact) => ({
          action: "update",
          fields: { Company: name },
          key: contact.PrimaryKey,
          table: "Contacts",
        }))
      );
      void contactsCollection.utils.writeUpsert(
        savedRecords<TContacts>(saved, "Contacts").map(toContactItem)
      );
      if (deals.length > 0) {
        void dealsCollection.utils.writeUpdate(
          deals.map((deal) => ({ "Contacts::Company": name, ID: deal.ID }))
        );
      }
      patchActivities(
        activities.map((activity) => ({
          ...activity,
          "Contacts::Company": name,
        }))
      );
    },
    onMutate: () => {
      for (const contact of contacts) {
        contactsCollection.update(contact.PrimaryKey, (draft) => {
          draft.Company = name;
        });
      }
      for (const deal of deals) {
        dealsCollection.update(deal.ID, (draft) => {
          draft["Contacts::Company"] = name;
        });
      }
      for (const activity of activities) {
        activitiesCollection.update(activity.ID, (draft) => {
          draft["Contacts::Company"] = name;
        });
      }
    },
  });
  return { count: contacts.length, transaction: action(null) };
};

// ------------------------------------------- phones, emails and addresses

type PhoneInput = Pick<PhoneItem, (typeof PHONE_FIELDS)[number]>;
type EmailInput = Pick<EmailItem, (typeof EMAIL_FIELDS)[number]>;
export type AddressInput = Omit<
  Pick<
    AddressItem,
    | "Address Line 1"
    | "Address Line 2"
    | "City"
    | "Country"
    | "Postal Code"
    | "State"
    | "Type"
  >,
  never
>;

export const savePhone = (
  contactKey: string,
  values: Omit<PhoneInput, "ForeignKey">,
  existing?: PhoneItem
) =>
  existing
    ? phonesCollection.update(existing.PrimaryKey, (draft) => {
        Object.assign(draft, values);
      })
    : phonesCollection.insert({
        ...blank<PhoneItem>(ZPhoneNumbers),
        ...values,
        ForeignKey: contactKey,
        PrimaryKey: pendingKey(),
        createdIso: isoNow(),
        modId: "",
        recordId: "",
      });

export const saveEmail = (
  contactKey: string,
  values: Omit<EmailInput, "ForeignKey">,
  existing?: EmailItem
) =>
  existing
    ? emailsCollection.update(existing.PrimaryKey, (draft) => {
        Object.assign(draft, values);
      })
    : emailsCollection.insert({
        ...blank<EmailItem>(ZEmailAddresses),
        ...values,
        ForeignKey: contactKey,
        PrimaryKey: pendingKey(),
        createdIso: isoNow(),
        modId: "",
        recordId: "",
      });

export const saveAddress = (
  contactKey: string,
  values: AddressInput,
  existing?: AddressItem
) =>
  existing
    ? addressesCollection.update(existing.PrimaryKey, (draft) => {
        Object.assign(draft, values);
      })
    : addressesCollection.insert({
        ...blank<AddressItem>(ZAddresses),
        ...values,
        ForeignKey: contactKey,
        PrimaryKey: pendingKey(),
        createdIso: isoNow(),
        modId: "",
        recordId: "",
      });

export const deletePhone = (phone: PhoneItem) =>
  phonesCollection.delete(phone.PrimaryKey);
export const deleteEmail = (email: EmailItem) =>
  emailsCollection.delete(email.PrimaryKey);
export const deleteAddress = (address: AddressItem) =>
  addressesCollection.delete(address.PrimaryKey);

// ------------------------------------------------------------------- deals

export type DealInput = Pick<
  TDeal,
  "Amount" | "Date_ExpectedClose" | "ID_Contact" | "Name" | "Notes" | "Stage"
>;

/**
 * What FileMaker will calculate for a deal, worked out at once so the board
 * and the dashboard move with the click; FileMaker's answer replaces it.
 */
const dealEstimates = (
  fields: Pick<TDeal, "Amount" | "Date_Closed" | "Date_ExpectedClose" | "Stage">
) => {
  const probability = STAGE_PROBABILITY[fields.Stage] ?? 0;
  return {
    ...dealDates(fields),
    AmountWeighted_calc: Number(fields.Amount || 0) * probability,
    Probability_calc: probability,
  };
};

export const addDeal = (input: DealInput) => {
  const fields = { ...input, ...stageChange(input.Stage, undefined, today()) };
  const withDates = { Date_Closed: "", ...fields };
  return dealsCollection.insert({
    ...blank<DealItem>(ZDeal),
    ...withDates,
    ...relatedContact(contactsCollection.get(input.ID_Contact)),
    ...dealEstimates(withDates),
    ID: pendingKey(),
    createdIso: isoNow(),
    modId: "",
    recordId: "",
  });
};

/** Save edits; a stage change stamps or clears the close date. */
export const updateDeal = (deal: DealItem, input: Partial<DealInput>) =>
  dealsCollection.update(deal.ID, (draft) => {
    const stage =
      input.Stage === undefined
        ? {}
        : stageChange(input.Stage, deal.Stage, today());
    Object.assign(draft, input, stage);
    Object.assign(draft, dealEstimates(draft));
    if (
      input.ID_Contact !== undefined &&
      input.ID_Contact !== deal.ID_Contact
    ) {
      Object.assign(
        draft,
        relatedContact(contactsCollection.get(input.ID_Contact))
      );
    }
  });

export const moveDeal = (deal: DealItem, stage: string) =>
  updateDeal(deal, { Stage: stage });

/**
 * Put a deal where it was dropped on the board: its new position, and its
 * new stage when it changed column, with the stage's close-date rule. Other
 * deals renumbered by the move go in the same update, so FileMaker saves the
 * whole move as one transaction (board-order.ts).
 */
export const placeDeal = (
  deal: DealItem,
  stage: string,
  positions: { id: string; position: number }[]
) => {
  const byId = new Map(positions.map((item) => [item.id, item.position]));
  byId.set(deal.ID, byId.get(deal.ID) ?? Number(deal.BoardPosition || 0));
  const stageFields =
    stage === deal.Stage ? {} : stageChange(stage, deal.Stage, today());
  return dealsCollection.update([...byId.keys()], (drafts) => {
    for (const draft of drafts) {
      draft.BoardPosition = byId.get(draft.ID) ?? draft.BoardPosition;
      if (draft.ID === deal.ID) {
        Object.assign(draft, stageFields);
        Object.assign(draft, dealEstimates(draft));
      }
    }
  });
};

/**
 * Delete a deal. Its activities belong to the contact's history and stay,
 * unlinked in the same transaction so none points at a deal that is gone.
 * Activities load on demand, so FileMaker is asked which ones link to it.
 */
export const deleteDeal = (deal: DealItem) => {
  const linked = activitiesCollection.toArray.filter(
    (activity) => activity.ID_Deal === deal.ID
  );
  const action = createOptimisticAction<null>({
    mutationFn: async () => {
      const found = await ActivityLayout.find({
        ignoreEmptyResult: true,
        limit: 1000,
        query: { ID_Deal: `==${escapeFindText(deal.ID)}` },
      });
      const saved = await saveChanges([
        ...found.data.map((activity): Change => ({
          action: "update",
          fields: { ID_Deal: "" },
          key: activity.fieldData.ID,
          table: "Activity",
        })),
        { action: "delete", key: deal.ID, table: "Deal" },
      ]);
      void dealsCollection.utils.writeDelete(deal.ID);
      patchActivities(
        savedRecords<TActivity>(saved, "Activity").map(toActivityItem)
      );
      // Unlinking changes no dates, so last-contacted stands.
      afterActivityWrite([]);
    },
    onMutate: () => {
      dealsCollection.delete(deal.ID);
      for (const activity of linked) {
        activitiesCollection.update(activity.ID, (draft) => {
          draft.ID_Deal = "";
          draft["Activity_Deal::Name"] = "";
        });
      }
    },
  });
  return action(null);
};

// -------------------------------------------------------------- activities

export type ActivityInput = Pick<
  TActivity,
  "Date_Activity" | "ID_Contact" | "ID_Deal" | "Notes" | "Subject" | "Type"
> & { done: boolean };

/** The fields an activity saves, with completion worked out from `done`. */
const activityFields = (input: ActivityInput) => {
  const { done, ...fields } = input;
  // Something logged as done was finished on its own date, or today when it
  // has none; a planned activity is not finished at all.
  return { ...fields, ...completion(done, fields.Date_Activity || today()) };
};

export const addActivity = (input: ActivityInput) => {
  const fields = activityFields(input);
  return activitiesCollection.insert({
    ...blank<ActivityItem>(ZActivity),
    ...fields,
    ...relatedContact(contactsCollection.get(input.ID_Contact)),
    "Activity_Deal::Name": input.ID_Deal
      ? (dealsCollection.get(input.ID_Deal)?.Name ?? "")
      : "",
    ID: pendingKey(),
    createdIso: isoNow(),
    dateIso: fileMakerDateToIso(fields.Date_Activity),
    modId: "",
    recordId: "",
  });
};

export const updateActivity = (activity: ActivityItem, input: ActivityInput) =>
  activitiesCollection.update(activity.ID, (draft) => {
    const fields = activityFields(input);
    // Editing a finished activity keeps the day it was finished.
    if (input.done && Number(activity.Done) === 1) {
      fields.Date_Completed = activity.Date_Completed;
    }
    Object.assign(draft, fields, {
      "Activity_Deal::Name": input.ID_Deal
        ? (dealsCollection.get(input.ID_Deal)?.Name ?? "")
        : "",
      dateIso: fileMakerDateToIso(fields.Date_Activity),
    });
  });

/** Tick a planned activity off, or reopen a finished one. */
export const setActivityDone = (activity: ActivityItem, done: boolean) =>
  activitiesCollection.update(activity.ID, (draft) => {
    Object.assign(draft, completion(done, today()));
  });

export const deleteActivity = (activity: ActivityItem) =>
  activitiesCollection.delete(activity.ID);
