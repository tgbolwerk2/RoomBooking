import { SAVE_SCRIPT, TABLES } from "@/data/save-changes";
import type { Change, CrmTable } from "@/data/save-changes";

import type { FieldValues, MockDataApi, MockRecord } from "./mock-data-api";
import { mockDevServer } from "./mock-dev-server";

/**
 * The fields `Save CRM Changes` lets the app write, per table, copied from the
 * script in the file rather than from the app: a test fails if the app sends
 * a field FileMaker would refuse.
 */
const WRITABLE: Record<CrmTable, readonly string[]> = {
  Activity: [
    "Date_Activity",
    "Date_Completed",
    "Done",
    "ID_Contact",
    "ID_Deal",
    "Notes",
    "Subject",
    "Type",
  ],
  Addresses: [
    "Address Line 1",
    "Address Line 2",
    "City",
    "Country",
    "ForeignKey",
    "Postal Code",
    "State",
    "Type",
  ],
  Contacts: [
    "Company",
    "First Name",
    "Job Title",
    "Last Name",
    "Status",
    "Title",
    "Website",
  ],
  Deal: [
    "Amount",
    "BoardPosition",
    "Date_Closed",
    "Date_ExpectedClose",
    "ID_Contact",
    "Name",
    "Notes",
    "Stage",
  ],
  "Email Addresses": ["Address", "ForeignKey", "Type"],
  "Phone Numbers": ["ForeignKey", "Number", "Type"],
};

class ScriptError extends Error {
  readonly code: number;

  constructor(code: number, message: string) {
    super(message);
    this.name = "ScriptError";
    this.code = code;
  }
}

/** The batch problem the script reports before touching anything, if any. */
const invalidChange = (
  change: Change,
  position: number
): string | undefined => {
  const allowed = WRITABLE[change.table] as readonly string[] | undefined;
  if (!allowed) {
    return `Change ${position}: unknown table "${String(change.table)}".`;
  }
  if (!["create", "delete", "update"].includes(change.action)) {
    return `Change ${position}: action must be create, update or delete.`;
  }
  if (change.action !== "create" && !change.key) {
    return `Change ${position}: an ${change.action} needs the record’s key.`;
  }
  const names = [
    ...Object.keys("fields" in change ? change.fields : {}),
    ...Object.keys("links" in change ? (change.links ?? {}) : {}),
  ];
  const bad = names.filter((name) => !allowed.includes(name));
  return bad.length > 0
    ? `Change ${position}: ${change.table} has no writable field ${bad.join(", ")}.`
    : undefined;
};

export interface SaveChangesOptions {
  /** Each table's Data API layout in the mock. */
  layouts: Record<CrmTable, string>;
  /**
   * What FileMaker works out on a saved record, beyond the values sent:
   * calculations and related fields.
   */
  derive?: (table: CrmTable, fieldData: FieldValues) => FieldValues;
}

/**
 * Stand in for the file's `Save CRM Changes ( changes )` script: check the
 * batch, apply it change by change, and undo all of it when any change fails,
 * as Open Transaction … Commit Transaction does. Answers with every saved
 * record read back, or FileMaker's error with nothing saved.
 */
export const mockSaveChanges = (
  dataApi: MockDataApi,
  { layouts, derive }: SaveChangesOptions
) => {
  const live = (table: CrmTable, key: string): MockRecord | undefined => {
    const layout = dataApi.layout(layouts[table]);
    const keyField = TABLES[table].key;
    const found = layout
      .all()
      .find((record) => record.fieldData[keyField] === key);
    return found ? layout.byRecordId(found.recordId) : undefined;
  };

  const settle = (table: CrmTable, record: MockRecord) => {
    Object.assign(record.fieldData, derive?.(table, record.fieldData) ?? {});
  };

  const apply = (
    change: Change,
    position: number,
    refs: Map<string, string>
  ) => {
    const failure = dataApi.takeFailure(change.action);
    if (failure) {
      throw new ScriptError(failure.code, failure.message);
    }
    const layout = dataApi.layout(layouts[change.table]);
    const keyField = TABLES[change.table].key;
    if (change.action === "create") {
      const links: FieldValues = {};
      for (const [field, ref] of Object.entries(change.links ?? {})) {
        const linked = refs.get(ref);
        if (!linked) {
          throw new ScriptError(
            1,
            `Change ${position} links to "${ref}", which no earlier change created.`
          );
        }
        links[field] = linked;
      }
      const record = layout.insert({ ...change.fields, ...links }, true);
      settle(change.table, record);
      const key = String(record.fieldData[keyField]);
      if (change.ref) {
        refs.set(change.ref, key);
      }
      return key;
    }
    const record = live(change.table, change.key);
    if (!record) {
      throw new ScriptError(
        5002,
        `FileMaker no longer has this record (change ${position}, ${change.table}).`
      );
    }
    if (change.action === "delete") {
      layout.remove(record.recordId);
    } else {
      Object.assign(record.fieldData, change.fields);
      record.modId = String(Number(record.modId) + 1);
      settle(change.table, record);
    }
    return change.key;
  };

  mockDevServer.script(SAVE_SCRIPT, (param) => {
    const { changes } = JSON.parse(param) as { changes?: Change[] };
    if (!Array.isArray(changes) || changes.length === 0) {
      return {
        errorCode: 1,
        message: "Pass changes, a list of creates, updates and deletes.",
      };
    }
    for (const [index, change] of changes.entries()) {
      const problem = invalidChange(change, index + 1);
      if (problem) {
        return { errorCode: 1, message: problem };
      }
    }
    const before = dataApi.snapshot();
    try {
      const refs = new Map<string, string>();
      const keys = changes.map((change, index) =>
        apply(change, index + 1, refs)
      );
      return {
        data: {
          readError: "",
          results: changes.map((change, index) => {
            const key = keys[index] ?? "";
            const record =
              change.action === "delete" ? undefined : live(change.table, key);
            return {
              action: change.action,
              key,
              ref: change.action === "create" ? (change.ref ?? "") : "",
              table: change.table,
              ...(record ? { record: structuredClone(record) } : {}),
            };
          }),
        },
        errorCode: 0,
      };
    } catch (error) {
      dataApi.restore(before);
      if (error instanceof ScriptError) {
        return { errorCode: error.code, message: error.message };
      }
      throw error;
    }
  });
};
