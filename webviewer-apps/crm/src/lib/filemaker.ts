import { FileMakerError, fmFetch } from "@adk/fmdapi";

/**
 * Number fields arrive as a number, or as "" when empty. Treat empty and
 * unparseable values as the fallback.
 */
export const toNumber = (value: unknown, fallback = 0): number => {
  if (value === "" || value === null || value === undefined) {
    return fallback;
  }
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** Like `toNumber`, but keeps "no value" distinct from zero. */
export const toOptionalNumber = (value: unknown): number | undefined => {
  if (value === "" || value === null || value === undefined) {
    return undefined;
  }
  const parsed = toNumber(value, Number.NaN);
  return Number.isNaN(parsed) ? undefined : parsed;
};

const FM_DATE = /^(?<month>\d{1,2})\/(?<day>\d{1,2})\/(?<year>\d{4})/u;
const ISO_DATE = /^(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})$/u;
const FM_TIME = /\s(?<hours>\d{1,2}):(?<minutes>\d{2}):(?<seconds>\d{2})/u;

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * A FileMaker date (`M/D/YYYY`) or timestamp (`M/D/YYYY H:MM:SS`) as a local
 * Date, or undefined when the field is empty.
 */
export const parseFileMakerDate = (value: unknown): Date | undefined => {
  const text = String(value ?? "");
  const match = FM_DATE.exec(text);
  if (!match?.groups) {
    return undefined;
  }
  const { day, month, year } = match.groups;
  const time = FM_TIME.exec(text)?.groups;
  return new Date(
    Number(year),
    Number(month) - 1,
    Number(day),
    Number(time?.hours ?? 0),
    Number(time?.minutes ?? 0),
    Number(time?.seconds ?? 0)
  );
};

/** A Date in the `MM/DD/YYYY` form FileMaker accepts for date fields and finds. */
export const toFileMakerDate = (date: Date): string =>
  `${pad(date.getMonth() + 1)}/${pad(date.getDate())}/${date.getFullYear()}`;

/** A local Date as `YYYY-MM-DD`. */
export const toIsoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** An `<input type="date">` value (`YYYY-MM-DD`) for a FileMaker date. */
export const fileMakerDateToIso = (value: unknown): string => {
  const date = parseFileMakerDate(value);
  return date ? toIsoDate(date) : "";
};

/** A FileMaker date for an `<input type="date">` value; "" clears the field. */
export const isoToFileMakerDate = (value: string): string => {
  const match = ISO_DATE.exec(value);
  if (!match?.groups) {
    return "";
  }
  const { day, month, year } = match.groups;
  return `${month}/${day}/${year}`;
};

const FIND_OPERATORS = /[\\@*#?!=<>"~/]/gu;

/**
 * Escape FileMaker find operators, so that user input such as `A/B-100` or
 * `5"` is searched for literally instead of being read as a range or a quote.
 */
export const escapeFindText = (text: string): string =>
  text.replaceAll(FIND_OPERATORS, String.raw`\$&`);

/** A find criterion matching fields that contain `text` anywhere. */
export const containsCriterion = (text: string): string =>
  `*${escapeFindText(text.trim())}*`;

/** True for FileMaker's error, optionally with one specific code. */
export const isFileMakerError = (
  error: unknown,
  code?: string
): error is FileMakerError =>
  error instanceof FileMakerError &&
  (code === undefined || error.code === code);

const FIELD_SEPARATOR = 31;
const ROW_SEPARATOR = 30;

/**
 * ExecuteSQL's text as rows of fields, split on the separators the app's
 * scripts use: Char ( 31 ) between fields and Char ( 30 ) between rows.
 */
export const parseSqlRows = (text: string | undefined): string[][] =>
  text
    ? text
        .split(String.fromCodePoint(ROW_SEPARATOR))
        .map((row) => row.split(String.fromCodePoint(FIELD_SEPARATOR)))
    : [];

interface SqlResult {
  data?: string;
  error?: string;
}

/**
 * Run a read-only SQL query through ADK's `ADK_execute_sql` script, which wraps
 * FileMaker's ExecuteSQLe. Rows come back as string arrays; numbers and dates
 * are FileMaker's SQL text (`1234.5`, `2026-10-05`).
 */
export const runSql = async (
  sql: string,
  params: (string | number)[] = []
): Promise<string[][]> => {
  const result = (await fmFetch("ADK_execute_sql", {
    fieldSeparatorCode: FIELD_SEPARATOR,
    params: params.map((value) => ({
      type: typeof value === "number" ? "number" : "text",
      value,
    })),
    rowSeparatorCode: ROW_SEPARATOR,
    sql,
  })) as SqlResult | undefined;
  if (!result || result.error) {
    throw new Error(result?.error ?? "The SQL query returned no result.");
  }
  return parseSqlRows(result.data);
};
