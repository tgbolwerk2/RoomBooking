import {
  and,
  eq,
  gt,
  ilike,
  inArray,
  lower,
  lt,
  or,
  useLiveQuery,
} from "@tanstack/react-db";

import { dealsCollection } from "@/data/collections";

import { CLOSED_STAGES, OPEN_STAGES } from "./stages";

/**
 * Deals are an eager collection, so the board, the closed list, a contact's
 * deals and the dashboard's totals are all live queries over rows in memory:
 * dragging a card moves it before FileMaker answers.
 */

export type { DealItem } from "@/data/items";
export type { DealInput } from "@/data/mutations";

export const CLOSED_PAGE_SIZE = 25;

export interface ClosedDealFilters {
  q?: string;
  outcome?: "Lost" | "Won";
  page: number;
}

/** A search across the deal's name and its contact's name and company. */
const matching = (
  deal: {
    Name: unknown;
    "Contacts::Company": unknown;
    "Contacts::First Name": unknown;
    "Contacts::Last Name": unknown;
  },
  text: string
) => {
  const pattern = `%${text}%`;
  return or(
    ilike(deal.Name as never, pattern),
    ilike(deal["Contacts::Company"] as never, pattern),
    ilike(deal["Contacts::First Name"] as never, pattern),
    ilike(deal["Contacts::Last Name"] as never, pattern)
  );
};

/** Open deals, soonest expected close first, for the pipeline board. */
export const usePipeline = (search?: string) => {
  const text = search?.trim() ?? "";
  return useLiveQuery({
    query: (q) => {
      const open = q
        .from({ deal: dealsCollection })
        .where(({ deal }) => inArray(deal.Stage, [...OPEN_STAGES]));
      const filtered = text
        ? open.where(({ deal }) => matching(deal, text))
        : open;
      return filtered
        .orderBy(({ deal }) => deal.closeIso, "asc")
        .orderBy(({ deal }) => lower(deal.Name), "asc");
    },
  });
};

/** Won and lost deals, most recently closed first, a page at a time. */
export const useClosedDeals = (filters: ClosedDealFilters) => {
  const text = filters.q?.trim() ?? "";
  const stages = filters.outcome ? [filters.outcome] : [...CLOSED_STAGES];
  const { data, isLoading } = useLiveQuery({
    query: (q) => {
      const closed = q
        .from({ deal: dealsCollection })
        .where(({ deal }) => inArray(deal.Stage, stages));
      const filtered = text
        ? closed.where(({ deal }) => matching(deal, text))
        : closed;
      return filtered
        .orderBy(({ deal }) => deal.closedIso, "desc")
        .orderBy(({ deal }) => lower(deal.Name), "asc");
    },
  });
  const rows = data ?? [];
  const start = (filters.page - 1) * CLOSED_PAGE_SIZE;
  return {
    isLoading,
    records: rows.slice(start, start + CLOSED_PAGE_SIZE),
    total: rows.length,
  };
};

/** Every deal with one contact, latest expected close first. */
export const useContactDeals = (contactKey: string) =>
  useLiveQuery({
    query: (q) =>
      q
        .from({ deal: dealsCollection })
        .where(({ deal }) => eq(deal.ID_Contact, contactKey))
        .orderBy(({ deal }) => deal.closeIso, "desc"),
  });

/** Every deal with anyone at one company, through the contact's company. */
export const useCompanyDeals = (company: string) =>
  useLiveQuery({
    query: (q) =>
      q
        .from({ deal: dealsCollection })
        .where(({ deal }) => eq(deal["Contacts::Company"], company))
        .orderBy(({ deal }) => deal.closeIso, "desc"),
  });

/** Quick lookups for the palette. */
export const useDealSearch = (text: string, limit = 6) => {
  const trimmed = text.trim();
  const { data } = useLiveQuery({
    query: (q) =>
      trimmed
        ? q
            .from({ deal: dealsCollection })
            .where(({ deal }) => matching(deal, trimmed))
            .orderBy(({ deal }) => lower(deal.Name), "asc")
            .limit(limit)
        : undefined,
  });
  return data ?? [];
};

export interface OpenDealTotals {
  count: number;
  value: number;
}

/** Each contact's open deals and their value, live. */
export const useOpenDealTotals = (): Map<string, OpenDealTotals> => {
  const { data } = usePipeline();
  const totals = new Map<string, OpenDealTotals>();
  for (const deal of data ?? []) {
    const current = totals.get(deal.ID_Contact) ?? { count: 0, value: 0 };
    current.count += 1;
    current.value += Number(deal.Amount || 0);
    totals.set(deal.ID_Contact, current);
  }
  return totals;
};

/** Open deals whose expected close date has passed, the longest overdue first. */
export const useOverdueDeals = (todayIso: string) =>
  useLiveQuery({
    query: (q) =>
      q
        .from({ deal: dealsCollection })
        .where(({ deal }) =>
          and(
            inArray(deal.Stage, [...OPEN_STAGES]),
            gt(deal.closeIso, ""),
            lt(deal.closeIso, todayIso)
          )
        )
        .orderBy(({ deal }) => deal.closeIso, "asc"),
  });
