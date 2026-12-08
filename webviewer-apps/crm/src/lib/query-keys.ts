/**
 * Query keys for what is not a collection: FileMaker's SQL aggregates and
 * the value lists. Records live in the TanStack DB collections in src/data;
 * see src/data/freshness.ts for what a write makes stale.
 */
export const queryRoots = {
  dashboard: ["dashboard"],
  summaries: ["summaries"],
  valueLists: ["value-lists"],
} as const;

/** Each contact's latest completed activity: seeded by the records call. */
export const LAST_CONTACTED_KEY = [
  ...queryRoots.summaries,
  "last-contacted",
] as const;

/**
 * Whether the file is a fresh copy whose sample has not been loaded: the
 * file's `Start App` sets the flag when it creates the copy's ADK record,
 * `Get CRM Records` reports it, and `Load Sample Data` clears it.
 */
export const FRESH_COPY_KEY = ["start", "fresh-copy"] as const;
