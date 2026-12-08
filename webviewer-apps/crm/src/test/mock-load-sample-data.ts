import { readFileSync } from "node:fs";
import path from "node:path";

import { TABLES } from "@/data/save-changes";
import type { CrmTable } from "@/data/save-changes";
import { SAMPLE_SCRIPT } from "@/features/sample-data/load-sample-data";
import { toFileMakerDate } from "@/lib/filemaker";

import type { FieldValues, MockDataApi } from "./mock-data-api";
import { mockDevServer } from "./mock-dev-server";
import type { SaveChangesOptions } from "./mock-save-changes";

/** One record of templates/crm/sample-data.json. */
export interface SampleRecord {
  ref?: string;
  fields?: Record<string, string>;
  days?: Record<string, number>;
  links?: Record<string, string>;
}

export interface SampleData {
  tables: { table: string; records: SampleRecord[] }[];
}

/**
 * The sample the file keeps in its persistent data, read from the repository
 * copy that `pnpm sample:push` writes there. Tests use it as the mock
 * FileMaker's `SampleData`, so they load what the file loads.
 */
export const readSampleData = (): SampleData =>
  JSON.parse(
    // Tests run from webviewer-apps/crm.
    readFileSync(
      path.resolve(process.cwd(), "../../templates/crm/sample-data.json"),
      "utf-8"
    )
  ) as SampleData;

const isCrmTable = (table: string): table is CrmTable => table in TABLES;

/**
 * The Monday on or before `date`, whatever the locale's week: Load Sample
 * Data counts `days` from it, so a sample date keeps its weekday whenever the
 * sample is loaded.
 */
export const sampleAnchor = (date: Date) =>
  new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() - ((date.getDay() + 6) % 7)
  );

/** The load week's Monday plus `days`, as FileMaker shows a date. */
const daysFrom = (now: Date, days: number) => {
  const anchor = sampleAnchor(now);
  return toFileMakerDate(
    new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + days)
  );
};

/** What the mock FileMaker's start state holds: Start App's flag. */
export interface StartState {
  freshCopy: boolean;
  /** Set by a test to hold the load until it resolves. */
  loadGate?: Promise<unknown>;
}

/**
 * Stand in for the file's `Load Sample Data` script: clear the fresh-copy
 * flag, refuse a file that holds any CRM record, then create every sample
 * record, resolving refs to the keys the mock auto-enters and day offsets
 * against this week's Monday, all or nothing.
 */
export const mockLoadSampleData = (
  dataApi: MockDataApi,
  state: StartState,
  { layouts, derive }: SaveChangesOptions
) => {
  mockDevServer.script(SAMPLE_SCRIPT, async () => {
    state.freshCopy = false;
    await state.loadGate;
    const tables = Object.values(layouts);
    if (tables.some((layout) => dataApi.records(layout).length > 0)) {
      return {
        errorCode: 1,
        message:
          "The file already holds CRM records; the sample is only loaded into an empty file.",
      };
    }
    const before = dataApi.snapshot();
    const refs = new Map<string, string>();
    const counts: Record<string, number> = {};
    const now = new Date();
    for (const { table, records } of readSampleData().tables) {
      if (!isCrmTable(table)) {
        dataApi.restore(before);
        return { errorCode: 1, message: `Unknown table "${table}".` };
      }
      for (const record of records) {
        const values: FieldValues = { ...record.fields };
        for (const [field, days] of Object.entries(record.days ?? {})) {
          values[field] = daysFrom(now, days);
        }
        for (const [field, ref] of Object.entries(record.links ?? {})) {
          const key = refs.get(ref);
          if (!key) {
            dataApi.restore(before);
            return { errorCode: 1, message: `Unknown ref "${ref}".` };
          }
          values[field] = key;
        }
        const created = dataApi.layout(layouts[table]).insert(values, true);
        Object.assign(
          created.fieldData,
          derive?.(table, created.fieldData) ?? {}
        );
        if (record.ref) {
          refs.set(record.ref, String(created.fieldData[TABLES[table].key]));
        }
      }
      counts[table] = records.length;
    }
    return { data: { counts }, errorCode: 0 };
  });
};
