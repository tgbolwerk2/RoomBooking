import type { clientTypes } from "@adk/fmdapi";
import { safeRandomUUID } from "@tanstack/react-db";

import type { TActivity } from "@/config/schemas/filemaker/Activity";
import type { TAddresses } from "@/config/schemas/filemaker/Addresses";
import type { TContacts } from "@/config/schemas/filemaker/Contacts";
import type { TDeal } from "@/config/schemas/filemaker/Deal";
import type { TEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import type { TPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import { fileMakerDateToIso, parseFileMakerDate } from "@/lib/filemaker";

/**
 * The items the collections hold: a record's fields exactly as the generated
 * schema types them, plus its FileMaker `recordId` and `modId` for writes, plus
 * a few sortable copies of FileMaker dates.
 *
 * FileMaker dates arrive as `MM/DD/YYYY`, which does not sort or compare as
 * text, so each date a live query filters or orders on gets an ISO twin
 * (`YYYY-MM-DD`, or `YYYY-MM-DDTHH:MM:SS` for timestamps). The twins are
 * derived here, on every row FileMaker returns, and by the mutation helpers on
 * every optimistic write; nothing else sets them.
 */
interface RecordRef {
  recordId: string;
  modId: string;
}

export type ContactItem = TContacts &
  RecordRef & { createdIso: string; modifiedIso: string };
export type PhoneItem = TPhoneNumbers & RecordRef & { createdIso: string };
export type EmailItem = TEmailAddresses & RecordRef & { createdIso: string };
export type AddressItem = TAddresses & RecordRef & { createdIso: string };
export type DealItem = TDeal &
  RecordRef & { closeIso: string; closedIso: string; createdIso: string };
export type ActivityItem = TActivity &
  RecordRef & { dateIso: string; createdIso: string };

const pad = (value: number) => String(value).padStart(2, "0");

/** A FileMaker timestamp as `YYYY-MM-DDTHH:MM:SS`, or "" when empty. */
export const timestampToIso = (value: unknown): string => {
  const date = parseFileMakerDate(value);
  if (!date) {
    return "";
  }
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
};

/** Now, as a local `YYYY-MM-DDTHH:MM:SS`, for an optimistic row's timestamps. */
export const isoNow = (now = new Date()): string =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

type Raw<T extends clientTypes.FieldData> = Pick<
  clientTypes.FMRecord<T>,
  "fieldData" | "modId" | "recordId"
>;

const ref = (record: { modId?: unknown; recordId: unknown }): RecordRef => ({
  modId: String(record.modId ?? ""),
  recordId: String(record.recordId),
});

export const toContactItem = (record: Raw<TContacts>): ContactItem => ({
  ...record.fieldData,
  ...ref(record),
  createdIso: timestampToIso(record.fieldData.CreationTimestamp),
  modifiedIso: timestampToIso(record.fieldData.ModificationTimestamp),
});

export const toPhoneItem = (record: Raw<TPhoneNumbers>): PhoneItem => ({
  ...record.fieldData,
  ...ref(record),
  createdIso: timestampToIso(record.fieldData.CreationTimestamp),
});

export const toEmailItem = (record: Raw<TEmailAddresses>): EmailItem => ({
  ...record.fieldData,
  ...ref(record),
  createdIso: timestampToIso(record.fieldData.CreationTimestamp),
});

export const toAddressItem = (record: Raw<TAddresses>): AddressItem => ({
  ...record.fieldData,
  ...ref(record),
  createdIso: timestampToIso(record.fieldData.CreationTimestamp),
});

/** A deal's sortable dates, from its FileMaker ones. */
export const dealDates = (
  fields: Pick<TDeal, "Date_Closed" | "Date_ExpectedClose">
) => ({
  closeIso: fileMakerDateToIso(fields.Date_ExpectedClose),
  closedIso: fileMakerDateToIso(fields.Date_Closed),
});

export const toDealItem = (record: Raw<TDeal>): DealItem => ({
  ...record.fieldData,
  ...ref(record),
  ...dealDates(record.fieldData),
  createdIso: timestampToIso(record.fieldData.recCreateTimestamp),
});

export const toActivityItem = (record: Raw<TActivity>): ActivityItem => ({
  ...record.fieldData,
  ...ref(record),
  createdIso: timestampToIso(record.fieldData.recCreateTimestamp),
  dateIso: fileMakerDateToIso(record.fieldData.Date_Activity),
});

/**
 * Keys for records FileMaker has not created yet. Every key field auto-enters
 * `Get ( UUID )` and refuses a value from outside (error 201, "Field cannot be
 * modified"), so a client key cannot become the record's key. A new item gets
 * one of these until FileMaker answers with the real one.
 */
const PENDING = "pending:";

export const pendingKey = () => `${PENDING}${safeRandomUUID()}`;

export const isPendingKey = (key: string) => key.startsWith(PENDING);

/** Only `fields` of `values`, for sending to FileMaker. */
export const pick = <T extends object>(
  values: T,
  fields: readonly string[]
): Partial<T> =>
  Object.fromEntries(
    fields
      .filter((field) => field in values)
      .map((field) => [field, (values as Record<string, unknown>)[field]])
  ) as Partial<T>;
