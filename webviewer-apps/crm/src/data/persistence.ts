import type { clientTypes } from "@adk/fmdapi";

import { RecordError } from "@/lib/record-error";

import { isPendingKey } from "./items";
import { fieldsOf, saveChanges, savedRecords } from "./save-changes";
import type { CrmTable } from "./save-changes";

/** The parts of a pending mutation the handlers read. */
export interface Mutation<TItem> {
  key: string | number;
  original: TItem | Record<string, never>;
  modified: TItem;
  changes: Partial<TItem>;
}

/** The key FileMaker knows a record by; a temporary key means it has none yet. */
const savedKey = (mutation: Mutation<unknown>): string => {
  const key = String(mutation.key);
  if (isPendingKey(key)) {
    throw new RecordError(
      "still-creating",
      "This record is still being created in FileMaker."
    );
  }
  return key;
};

/**
 * Save each mutation's changed fields, all in one transaction, and return the
 * records as FileMaker now has them: recalculated fields, the modification
 * timestamp.
 */
export const updateAndRead = async <
  TItem extends object,
  T extends clientTypes.FieldData,
>(
  table: CrmTable,
  mutations: Mutation<TItem>[],
  fields: readonly string[]
): Promise<clientTypes.FMRecord<T>[]> => {
  const saved = await saveChanges(
    mutations.map((mutation) => ({
      action: "update",
      fields: fieldsOf(mutation.changes, fields),
      key: savedKey(mutation),
      table,
    }))
  );
  const records = savedRecords<T>(saved, table);
  if (records.length < mutations.length) {
    throw new RecordError(
      "record-gone",
      "FileMaker no longer has this record."
    );
  }
  return records;
};

/**
 * Create each record, all in one transaction, and return what FileMaker
 * filled in: the key, the auto-entered values and timestamps, the
 * calculations.
 */
export const createAndRead = async <
  TItem extends object,
  T extends clientTypes.FieldData,
>(
  table: CrmTable,
  mutations: Mutation<TItem>[],
  fields: readonly string[]
): Promise<clientTypes.FMRecord<T>[]> => {
  const saved = await saveChanges(
    mutations.map((mutation) => ({
      action: "create",
      fields: fieldsOf(mutation.modified, fields),
      table,
    }))
  );
  const records = savedRecords<T>(saved, table);
  if (records.length < mutations.length) {
    throw new RecordError(
      "not-returned",
      "FileMaker did not return the record it created."
    );
  }
  return records;
};

/** Delete each record, all in one transaction. */
export const deleteRecords = async <TItem extends object>(
  table: CrmTable,
  mutations: Mutation<TItem>[]
) => {
  await saveChanges(
    mutations.map((mutation) => ({
      action: "delete",
      key: savedKey(mutation),
      table,
    }))
  );
};
