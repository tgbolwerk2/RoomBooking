import {
  and,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  or,
  useLiveQuery,
} from "@tanstack/react-db";

import { activitiesCollection } from "@/data/collections";
import { useToday } from "@/hooks/use-today";
import { toIsoDate } from "@/lib/filemaker";

/**
 * Activities sync on demand: each view here asks for a bounded subset (open
 * plans, a window of history, a search), which FileMaker answers in one find
 * and the collection keeps for five minutes. Within a subset, the live query
 * filters, sorts and pages in memory.
 */

export type { ActivityItem } from "@/data/items";
export type { ActivityInput } from "@/data/mutations";

export type ActivityView = "done" | "open";
export type DueFilter = "overdue" | "today" | "week";

export interface ActivityFilters {
  view: ActivityView;
  type?: string;
  due?: DueFilter;
  q?: string;
  /** Months of history the history view reaches back, without a search. */
  months?: number;
  page: number;
}

export const ACTIVITIES_PAGE_SIZE = 30;

/** History shows this many months unless asked for more, or searched. */
export const HISTORY_MONTHS = 3;

const DAYS_PER_WEEK = 7;

const addDays = (now: Date, days: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);

/** The first day of the month `months` months before this one. */
export const historyStart = (months: number, now = new Date()) =>
  toIsoDate(new Date(now.getFullYear(), now.getMonth() - (months - 1), 1));

/** The due-date range a filter means: before today, today, or this week. */
export const dueRange = (due: DueFilter, now = new Date()) => {
  const today = toIsoDate(now);
  switch (due) {
    case "overdue": {
      return { before: today };
    }
    case "today": {
      return { from: today, to: today };
    }
    default: {
      return { from: today, to: toIsoDate(addDays(now, DAYS_PER_WEEK - 1)) };
    }
  }
};

/** A search across the subject, the notes and the contact. */
const searching = (activity: Record<string, unknown>, text: string) => {
  const pattern = `%${text}%`;
  return or(
    ilike(activity.Subject as never, pattern),
    ilike(activity.Notes as never, pattern),
    ilike(activity["Contacts::First Name"] as never, pattern),
    ilike(activity["Contacts::Last Name"] as never, pattern),
    ilike(activity["Contacts::Company"] as never, pattern)
  );
};

/**
 * The activities page's list. Planned activities come back soonest first,
 * with undated ones split out as "someday"; history newest first.
 */
export const useActivityList = (filters: ActivityFilters) => {
  const now = useToday();
  const text = filters.q?.trim() ?? "";
  const open = filters.view === "open";
  const { data, isLoading } = useLiveQuery({
    query: (q) => {
      let query = q
        .from({ activity: activitiesCollection })
        .where(({ activity }) => eq(activity.Done, open ? 0 : 1));
      if (filters.type) {
        const { type } = filters;
        query = query.where(({ activity }) => eq(activity.Type, type));
      }
      if (open && filters.due) {
        const range = dueRange(filters.due, now);
        query = range.before
          ? query.where(({ activity }) =>
              and(gt(activity.dateIso, ""), lt(activity.dateIso, range.before))
            )
          : query.where(({ activity }) =>
              and(
                gte(activity.dateIso, range.from ?? ""),
                lte(activity.dateIso, range.to ?? "")
              )
            );
      }
      if (!open && !text) {
        // Without a search, history is a window that grows on request.
        const start = historyStart(filters.months ?? HISTORY_MONTHS, now);
        query = query.where(({ activity }) => gte(activity.dateIso, start));
      }
      if (text) {
        query = query.where(({ activity }) => searching(activity, text));
      }
      return query
        .orderBy(({ activity }) => activity.dateIso, open ? "asc" : "desc")
        .orderBy(({ activity }) => activity.createdIso, open ? "asc" : "desc");
    },
  });
  const rows = data ?? [];
  const dated = open ? rows.filter((row) => row.dateIso) : rows;
  const someday =
    open && !filters.due ? rows.filter((row) => !row.dateIso) : [];
  const start = (filters.page - 1) * ACTIVITIES_PAGE_SIZE;
  return {
    isLoading,
    onLastPage: start + ACTIVITIES_PAGE_SIZE >= dated.length,
    records: dated.slice(start, start + ACTIVITIES_PAGE_SIZE),
    someday,
    total: dated.length,
  };
};

/**
 * Activities the app already knows by key, such as the dashboard's lists,
 * served from what FileMaker last said with no call of their own.
 */
export const useActivitiesByKey = (
  keys: string[] | undefined,
  order: "asc" | "desc"
) =>
  useLiveQuery({
    query: (q) =>
      keys && keys.length > 0
        ? q
            .from({ activity: activitiesCollection })
            .where(({ activity }) => inArray(activity.ID, keys))
            .orderBy(({ activity }) => activity.dateIso, order)
            .orderBy(({ activity }) => activity.createdIso, order)
        : undefined,
  });
