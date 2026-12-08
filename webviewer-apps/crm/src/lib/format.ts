import { parseFileMakerDate } from "./filemaker";

const relativeDate = {
  daysAgo: (n: number) => `${n.toLocaleString("en-US")} days ago`,
  inDays: (n: number) => `In ${n.toLocaleString("en-US")} days`,
  today: "Today",
  tomorrow: "Tomorrow",
  yesterday: "Yesterday",
};

const relativePhrase = {
  daysAgo: (n: number) => `${n.toLocaleString("en-US")} days ago`,
  inDays: (n: number) => `in ${n.toLocaleString("en-US")} days`,
  today: "today",
  tomorrow: "tomorrow",
  yesterday: "yesterday",
};

const currency = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 0,
  style: "currency",
});

const compactCurrency = new Intl.NumberFormat("en-US", {
  currency: "USD",
  maximumFractionDigits: 1,
  notation: "compact",
  style: "currency",
});

const integer = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

const percent = new Intl.NumberFormat("en-US", {
  maximumFractionDigits: 0,
  style: "percent",
});

const shortDate = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

const dayMonth = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
});

const COMPACT_THRESHOLD = 100_000;

/** Whole dollars: deal amounts are estimates, and cents only add noise. */
export const formatCurrency = (value: number): string => currency.format(value);

/** Currency, abbreviated once it gets large enough to crowd a stat tile. */
export const formatCurrencyShort = (value: number): string =>
  Math.abs(value) >= COMPACT_THRESHOLD
    ? compactCurrency.format(value)
    : currency.format(value);

export const formatNumber = (value: number): string => integer.format(value);

export const formatPercent = (value: number): string => percent.format(value);

/** A FileMaker date or timestamp as `Oct 5, 2026`, or an em dash when empty. */
export const formatDate = (value: unknown): string => {
  const date = parseFileMakerDate(value);
  return date ? shortDate.format(date) : "—";
};

export const formatDayMonth = (date: Date): string => dayMonth.format(date);

const MS_PER_DAY = 86_400_000;
const DAYS_PER_WEEK = 7;

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

/**
 * Whole calendar days from today to a FileMaker date: negative in the past,
 * positive in the future, undefined when the field is empty.
 */
export const daysFromToday = (
  value: unknown,
  now = new Date()
): number | undefined => {
  const date = parseFileMakerDate(value);
  if (!date) {
    return undefined;
  }
  return Math.round(
    (startOfDay(date).getTime() - startOfDay(now).getTime()) / MS_PER_DAY
  );
};

type RelativeWords = typeof relativeDate;

const relative = (words: RelativeWords, value: unknown, now: Date): string => {
  const days = daysFromToday(value, now);
  const date = parseFileMakerDate(value);
  if (days === undefined || !date) {
    return "—";
  }
  if (days === 0) {
    return words.today;
  }
  if (days === -1) {
    return words.yesterday;
  }
  if (days === 1) {
    return words.tomorrow;
  }
  if (days < 0 && days > -DAYS_PER_WEEK) {
    return words.daysAgo(-days);
  }
  if (days > 0 && days < DAYS_PER_WEEK) {
    return words.inDays(days);
  }
  return shortDate.format(date);
};

/**
 * `Today`, `Yesterday`, `Tomorrow`, `3 days ago`, `In 4 days`, or the date for
 * anything a week or more away.
 */
export const formatRelativeDate = (value: unknown, now = new Date()): string =>
  relative(relativeDate, value, now);

/**
 * `formatRelativeDate` for the middle of a sentence: "was due 3 days ago",
 * "last contact yesterday", but "last contact Aug 14, 2026" keeps its capital.
 */
export const formatRelativePhrase = (
  value: unknown,
  now = new Date()
): string => relative(relativePhrase, value, now);
