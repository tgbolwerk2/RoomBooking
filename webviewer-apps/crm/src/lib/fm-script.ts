import { fmFetch } from "@adk/fmdapi";
import type { clientTypes } from "@adk/fmdapi";
import type { z } from "zod/v4";

/**
 * The result every CRM script exits with: `errorCode` 0 and the payload in
 * `data`, or an error number and a message. See the scripts in the file's
 * Utility folder, and templates/crm/README.md.
 */
export interface ScriptResult {
  errorCode?: number;
  message?: string;
  data?: unknown;
}

/**
 * A CRM script exited with an error. `code` is FileMaker's error number (-1
 * when the script returned nothing); the message is for developers, and the
 * screen explains the code instead (see `describeError`).
 */
export class FileMakerScriptError extends Error {
  readonly code: number;
  readonly script: string;

  constructor(script: string, code: number, message: string) {
    super(message);
    this.name = "FileMakerScriptError";
    this.code = code;
    this.script = script;
  }
}

/** A script's result, or the error it exited with. */
export const checkScriptResult = <T extends ScriptResult>(
  name: string,
  result: T | undefined
): T => {
  if (!result || result.errorCode !== 0) {
    throw new FileMakerScriptError(
      name,
      result?.errorCode ?? -1,
      result?.message ?? `FileMaker's “${name}” script returned no result.`
    );
  }
  return result;
};

/**
 * Call one of the CRM's own FileMaker scripts and return its `data`.
 *
 * FileMaker performs one script at a time, so a screen that needs six lists
 * waits six times if it asks for them separately. The page scripts gather a
 * whole screen in one call; this is how the app asks for one.
 */
export const callScript = async <T>(
  name: string,
  param: object
): Promise<T> => {
  const result = (await fmFetch(name, param)) as ScriptResult | undefined;
  return checkScriptResult(name, result).data as T;
};

/** A Data API read's `response`, as the page scripts return it. */
export interface DataApiPage {
  data?: { fieldData?: unknown; recordId?: unknown; modId?: unknown }[];
  dataInfo?: { foundCount?: number };
}

/**
 * A page's records, each checked against the layout's generated schema, as
 * the generated clients check theirs, so a renamed field fails here and not
 * three screens later.
 */
export const recordsFrom = <S extends z.ZodObject>(
  schema: S,
  page: DataApiPage | undefined
): clientTypes.FMRecord<z.infer<S>>[] =>
  (page?.data ?? []).map((raw) => ({
    fieldData: schema.parse(raw.fieldData),
    modId: String(raw.modId ?? ""),
    portalData: {},
    recordId: String(raw.recordId ?? ""),
  }));

/** How many records the read found, beyond the page it returned. */
export const foundCountOf = (page: DataApiPage | undefined): number =>
  page?.dataInfo?.foundCount ?? page?.data?.length ?? 0;
