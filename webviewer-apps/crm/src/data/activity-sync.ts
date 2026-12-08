import type { LoadSubsetOptions } from "@tanstack/react-db";

import { ActivityLayout } from "@/config/schemas/filemaker/client";
import { escapeFindText } from "@/lib/filemaker";

import {
  isoDateMapping,
  matchesTerms,
  toFindRequests,
  toTerms,
} from "./find-translation";
import type { Term } from "./find-translation";
import { toActivityItem } from "./items";
import type { ActivityItem } from "./items";
import { loadCompanyActivities, loadContactPage } from "./page-loads";
import type { EagerScopes } from "./page-loads";
import { queryClient } from "./query-client";

/**
 * How the on-demand activities collection gets the rows a live query asks
 * for. FileMaker answers one call at a time, so each subset costs at most one
 * call, and some cost none:
 *
 * 1. **Known activities** (`ID in […]`), such as the dashboard's lists or a
 *    refetch after a write: served from the rows the app last had from
 *    FileMaker, with a find only for any it has never seen.
 * 2. **One contact's activities** (`ID_Contact = key`): `Get Contact Page`,
 *    whose answer also refreshes that contact's details and deals.
 * 3. **One company's history** (`Contacts::Company = name`, done):
 *    `Get Company Page`, which refreshes its people and deals too.
 * 4. **Anything else**: one FileMaker find, translated from the predicate.
 */

/** The newest copy of every activity the app has had from FileMaker. */
const known = new Map<string, ActivityItem>();

/** Record what FileMaker said, and forget what it deleted. */
export const rememberActivities = (
  items: ActivityItem[],
  removed: string[] = []
) => {
  for (const item of items) {
    known.set(item.ID, item);
  }
  for (const key of removed) {
    known.delete(key);
  }
};

/**
 * Recent writes, in order. FileMaker takes calls one at a time, so a read
 * sent before a write lands answers with the rows as they were; when it
 * comes back, the writes made meanwhile are applied over it (see
 * `loadActivities`). Without this, renaming a company and opening its new
 * page at once would show the page without its history.
 */
interface ActivityWrite {
  id: string;
  /** Absent when the activity was deleted. */
  row?: ActivityItem;
  sequence: number;
}

const WRITE_LOG_LIMIT = 500;
const writeLog: ActivityWrite[] = [];
let writeSequence = 0;

const logWrites = (rows: ActivityItem[], removed: string[]) => {
  for (const row of rows) {
    writeSequence += 1;
    writeLog.push({ id: row.ID, row, sequence: writeSequence });
  }
  for (const id of removed) {
    writeSequence += 1;
    writeLog.push({ id, sequence: writeSequence });
  }
  writeLog.splice(0, Math.max(writeLog.length - WRITE_LOG_LIMIT, 0));
};

export const forgetActivities = () => {
  known.clear();
  writeLog.length = 0;
};

export const ACTIVITIES_ROOT = ["crm", "activities"] as const;

/**
 * Put FileMaker's answer to a write into every cached activities subset, in
 * place. An on-demand collection refetches every active subset after a direct
 * write (`writeUpsert` and friends) or a handler that returns nothing, which
 * here would be a FileMaker call per subset on screen. Patching the subsets'
 * Query data instead updates the collection with no call at all.
 *
 * A row is replaced wherever it already is, and goes into each subset whose
 * predicate it matches (each subset's key holds its predicate). It leaves a
 * subset only when deleted. A row that no longer matches a subset stays in
 * that subset's cache: the collection writes a changed value only through a
 * subset that already holds the row, and drops a row as soon as no subset
 * holds it. So moving it out would lose the change, or the row itself.
 * Live queries apply their own predicates, so a follow-up ticked off still
 * leaves "open plans" at once. The next refetch of that subset drops it.
 */
/** One cached subset with the rows patched in and the removed ones out. */
const patchSubset = (
  key: readonly unknown[],
  rows: ActivityItem[],
  gone: Set<string>
) => {
  const data = queryClient.getQueryData<ActivityItem[]>(key);
  if (!Array.isArray(data)) {
    return;
  }
  // Keys are ["crm", "activities", where?].
  const where = key.at(2);
  const terms =
    typeof where === "string"
      ? toTerms(JSON.parse(where) as Parameters<typeof toTerms>[0])
      : undefined;
  const next = data.filter((row) => !gone.has(row.ID));
  let changed = next.length !== data.length;
  for (const row of rows) {
    const index = next.findIndex((item) => item.ID === row.ID);
    if (index !== -1) {
      // Replaced even when it no longer belongs here: see patchActivities.
      next[index] = row;
      changed = true;
    } else if (terms && matchesTerms(terms, row)) {
      next.push(row);
      changed = true;
    }
  }
  if (changed) {
    queryClient.setQueryData(key, next);
  }
};

/** Patch a subset again once the fetch now in flight has stored its answer. */
const patchAfterFetch = (
  queryHash: string,
  key: readonly unknown[],
  rows: ActivityItem[],
  gone: Set<string>
) => {
  const cache = queryClient.getQueryCache();
  const unsubscribe = cache.subscribe((event) => {
    if (event.query.queryHash !== queryHash || event.type !== "updated") {
      return;
    }
    if (event.action.type === "success") {
      unsubscribe();
      // After the collection has taken the answer, so the patch is the
      // newest change it sees.
      setTimeout(() => patchSubset(key, rows, gone), 0);
    } else if (event.action.type === "error") {
      unsubscribe();
    }
  });
};

export const patchActivities = (
  rows: ActivityItem[],
  removed: string[] = []
) => {
  rememberActivities(rows, removed);
  logWrites(rows, removed);
  const gone = new Set(removed);
  for (const query of queryClient
    .getQueryCache()
    .findAll({ queryKey: ACTIVITIES_ROOT })) {
    patchSubset(query.queryKey, rows, gone);
    // A read FileMaker answered before this write would otherwise land on
    // top of it, with the rows as they were.
    if (query.state.fetchStatus === "fetching") {
      patchAfterFetch(query.queryHash, query.queryKey, rows, gone);
    }
  }
};

/** The value of `field` when the term is exactly `field = value`, and nothing else. */
const onlyEquals = (term: Term, field: string): unknown => {
  const comparisons = term.get(field);
  const [only] = comparisons ?? [];
  return comparisons?.length === 1 && only?.op === "eq"
    ? only.value
    : undefined;
};

/** The IDs, when every term is just `ID = …`. */
const idsOf = (terms: Term[]): string[] | undefined => {
  const ids = terms.map((term) =>
    term.size === 1 ? onlyEquals(term, "ID") : undefined
  );
  return ids.every((id) => typeof id === "string")
    ? (ids as string[])
    : undefined;
};

/** Finds this broad still have a ceiling, so a mistake cannot load a year of history. */
const FIND_LIMIT = 1000;

const find = async (query: Record<string, string>[]) => {
  const response = await ActivityLayout.find({
    ignoreEmptyResult: true,
    limit: FIND_LIMIT,
    query,
    sort: [
      { fieldName: "Date_Activity", sortOrder: "descend" },
      { fieldName: "recCreateTimestamp", sortOrder: "descend" },
    ],
  });
  if ((response.dataInfo?.foundCount ?? 0) > FIND_LIMIT) {
    console.warn(
      `[crm] activities: a find matched ${response.dataInfo?.foundCount} records; showing the newest ${FIND_LIMIT}.`
    );
  }
  const items = response.data.map(toActivityItem);
  rememberActivities(items);
  return items;
};

const MAPPINGS = { dateIso: isoDateMapping("Date_Activity") };

const loadSubset = async (
  options: LoadSubsetOptions | undefined,
  eager: EagerScopes
): Promise<ActivityItem[]> => {
  const terms = toTerms(options?.where);
  const ids = idsOf(terms);
  if (ids) {
    const missing = ids.filter((id) => !known.has(id));
    if (missing.length > 0) {
      await find(missing.map((id) => ({ ID: `==${escapeFindText(id)}` })));
    }
    return ids.flatMap((id) => {
      const item = known.get(id);
      return item ? [item] : [];
    });
  }
  const [term] = terms;
  if (terms.length === 1 && term) {
    const contactKey = onlyEquals(term, "ID_Contact");
    if (term.size === 1 && typeof contactKey === "string") {
      const items = await loadContactPage(contactKey, eager);
      rememberActivities(items);
      return items;
    }
    const company = onlyEquals(term, "Contacts::Company");
    if (
      term.size === 2 &&
      typeof company === "string" &&
      onlyEquals(term, "Done") === 1
    ) {
      const items = await loadCompanyActivities(company, eager);
      rememberActivities(items);
      return items;
    }
  }
  if (!options?.where) {
    throw new Error(
      "Activities load by subset: query them for a contact, a company, a status or a date window."
    );
  }
  return await find(toFindRequests(options.where, MAPPINGS));
};

/** A subset as FileMaker answered it, with the writes made since it was asked for. */
const withLaterWrites = (
  items: ActivityItem[],
  options: LoadSubsetOptions | undefined,
  since: number
) => {
  const later = writeLog.filter((write) => write.sequence > since);
  if (later.length === 0) {
    return items;
  }
  const terms = toTerms(options?.where);
  const byId = new Map(items.map((item) => [item.ID, item]));
  for (const write of later) {
    if (write.row && matchesTerms(terms, write.row)) {
      byId.set(write.id, write.row);
    } else {
      byId.delete(write.id);
    }
  }
  // The read also put its older copies in the registry; the writes win.
  rememberActivities(
    later.flatMap((write) => (write.row ? [write.row] : [])),
    later.filter((write) => !write.row).map((write) => write.id)
  );
  return [...byId.values()];
};

export const loadActivities = async (
  options: LoadSubsetOptions | undefined,
  eager: EagerScopes
): Promise<ActivityItem[]> => {
  const since = writeSequence;
  const items = await loadSubset(options, eager);
  return withLaterWrites(items, options, since);
};
