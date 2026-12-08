import type { CrmTable } from "@/data/save-changes";
import { callScript } from "@/lib/fm-script";

/**
 * The file's sample loader. The sample itself is not in the app: it lives in
 * the file's persistent data (name `SampleData`, instance `crm`), written
 * from templates/crm/sample-data.json by `pnpm sample:push`, and the script
 * creates every record in one FileMaker transaction. See the README.
 */
export const SAMPLE_SCRIPT = "Load Sample Data";

/** Records created, by table. */
export type SampleCounts = Partial<Record<CrmTable, number>>;

/**
 * Load the sample into an empty file, in one call. FileMaker refuses a file
 * that already holds CRM records, so a second load changes nothing.
 */
export const loadSampleData = async (): Promise<SampleCounts> => {
  const { counts } = await callScript<{ counts?: SampleCounts }>(
    SAMPLE_SCRIPT,
    {}
  );
  return counts ?? {};
};
