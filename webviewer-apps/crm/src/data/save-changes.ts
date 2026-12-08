import type { clientTypes } from "@adk/fmdapi";
import type { z } from "zod/v4";

import { ZActivity } from "@/config/schemas/filemaker/Activity";
import { ZAddresses } from "@/config/schemas/filemaker/Addresses";
import { ZContacts } from "@/config/schemas/filemaker/Contacts";
import { ZDeal } from "@/config/schemas/filemaker/Deal";
import { ZEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import { ZPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import { callScript, recordsFrom } from "@/lib/fm-script";

/**
 * # Every write is one FileMaker transaction
 *
 * The app never creates, updates or deletes a record through the Data API.
 * Each write, whether one field or a contact with its email and phone, is one
 * call to `Save CRM Changes ( changes )`. The script applies the whole batch
 * inside Open Transaction … Commit Transaction, in an off-screen window of its
 * own, and reads every saved record back after the commit. Either every change
 * is saved or none is, and FileMaker's answer carries the records as they now
 * are: keys, auto-entered values, calculations, related fields.
 *
 * A new record can be linked to another created earlier in the same batch:
 * give the parent a `ref`, and the child `links: { ForeignKey: ref }`.
 * FileMaker auto-enters a key at New Record, inside the transaction, so the
 * child gets the parent's real key before anything is committed.
 */
export const SAVE_SCRIPT = "Save CRM Changes ( changes )";

/** The tables the script writes, with each one's key and generated schema. */
export const TABLES = {
  Activity: { key: "ID", schema: ZActivity },
  Addresses: { key: "PrimaryKey", schema: ZAddresses },
  Contacts: { key: "PrimaryKey", schema: ZContacts },
  Deal: { key: "ID", schema: ZDeal },
  "Email Addresses": { key: "PrimaryKey", schema: ZEmailAddresses },
  "Phone Numbers": { key: "PrimaryKey", schema: ZPhoneNumbers },
} as const;

export type CrmTable = keyof typeof TABLES;

type FieldValue = string | number;

export type Change =
  | {
      table: CrmTable;
      action: "create";
      /** A name later changes in the batch link to. */
      ref?: string;
      fields: Record<string, FieldValue>;
      /** Key field → the `ref` of a record created earlier in the batch. */
      links?: Record<string, string>;
    }
  | {
      table: CrmTable;
      action: "update";
      key: string;
      fields: Record<string, FieldValue>;
    }
  | { table: CrmTable; action: "delete"; key: string };

export interface RawResult {
  table: CrmTable;
  action: Change["action"];
  key: string;
  ref?: string;
  record?: { fieldData?: unknown; recordId?: unknown; modId?: unknown };
}

/** One change as FileMaker saved it. `record` is absent for a delete. */
export interface Saved<
  T extends clientTypes.FieldData = clientTypes.FieldData,
> {
  table: CrmTable;
  action: Change["action"];
  key: string;
  ref?: string;
  record?: clientTypes.FMRecord<T>;
}

const parseRecord = (
  table: CrmTable,
  raw: RawResult["record"]
): clientTypes.FMRecord<clientTypes.FieldData> | undefined => {
  if (!raw) {
    return undefined;
  }
  const schema: z.ZodObject = TABLES[table].schema;
  return recordsFrom(schema, { data: [raw] })[0];
};

/**
 * Results as the script returns them, each record checked against its
 * table's generated schema. `Push Changes to App` sends the same shape.
 */
export const parseSaved = (results: RawResult[] | undefined): Saved[] =>
  (results ?? []).map((result) => ({
    action: result.action,
    key: result.key,
    record: parseRecord(result.table, result.record),
    ref: result.ref || undefined,
    table: result.table,
  }));

/**
 * Save a batch as one transaction. Resolves to each change as FileMaker saved
 * it, in the order sent, or throws FileMaker's message with nothing saved.
 */
export const saveChanges = async (changes: Change[]): Promise<Saved[]> => {
  if (changes.length === 0) {
    return [];
  }
  const data = await callScript<{ results?: RawResult[]; readError?: string }>(
    SAVE_SCRIPT,
    { changes }
  );
  if (data.readError) {
    // Committed, but the read-back failed: the screen keeps its own values.
    console.warn(
      `[crm] saved, but FileMaker's read-back failed: ${data.readError}`
    );
  }
  return parseSaved(data.results);
};

/** The saved records of one table, typed by its generated schema. */
export const savedRecords = <T extends clientTypes.FieldData>(
  saved: Saved[],
  table: CrmTable
): clientTypes.FMRecord<T>[] =>
  saved.flatMap((item) =>
    item.table === table && item.record
      ? [item.record as clientTypes.FMRecord<T>]
      : []
  );

/** Field values to send: only the writable ones, numbers kept as numbers. */
export const fieldsOf = (
  values: object,
  fields: readonly string[]
): Record<string, FieldValue> => {
  const out: Record<string, FieldValue> = {};
  for (const field of fields) {
    const value = (values as Record<string, unknown>)[field];
    if (value !== undefined && value !== null) {
      out[field] = typeof value === "number" ? value : String(value);
    }
  }
  return out;
};
