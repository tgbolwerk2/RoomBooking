import { count, inArray, useLiveQuery } from "@tanstack/react-db";
import { queryOptions } from "@tanstack/react-query";

import { ZActivity } from "@/config/schemas/filemaker/Activity";
import { rememberActivities } from "@/data/activity-sync";
import { contactsCollection, dealsCollection } from "@/data/collections";
import { toActivityItem } from "@/data/items";
import type { DealItem } from "@/data/items";
import { CONVERSATION_TYPES } from "@/features/activities/rules";
import type { ConversationType } from "@/features/activities/rules";
import { DEAL_STAGES, isOpenStage } from "@/features/deals/stages";
import { useToday } from "@/hooks/use-today";
import {
  parseSqlRows,
  toFileMakerDate,
  toIsoDate,
  toNumber,
} from "@/lib/filemaker";
import { callScript, foundCountOf, recordsFrom } from "@/lib/fm-script";
import type { DataApiPage } from "@/lib/fm-script";
import { queryRoots } from "@/lib/query-keys";

export interface CrmSummary {
  contacts: number;
  openDeals: number;
  openValue: number;
  /** Open value times each stage's probability: FileMaker's `AmountWeighted_calc`. */
  weightedValue: number;
  wonThisMonth: number;
  wonThisMonthCount: number;
  /** Won ÷ (won + lost) over the last 90 days; undefined when nothing closed. */
  winRate?: number;
  openTasks: number;
  overdueTasks: number;
}

export interface StageTotal {
  stage: string;
  deals: number;
  value: number;
}

export interface ConversationWeek {
  /** `YYYY-MM-DD` of the week's Monday. */
  week: string;
  counts: Record<ConversationType, number>;
}

const WIN_RATE_DAYS = 90;

const startOfMonth = (now: Date) =>
  new Date(now.getFullYear(), now.getMonth(), 1);

const daysBefore = (now: Date, days: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);

/** Won ÷ closed, or undefined when nothing closed. */
export const winRate = (won: number, lost: number): number | undefined =>
  won + lost > 0 ? won / (won + lost) : undefined;

export interface CrmOverview {
  summary: CrmSummary;
  /** Open stages in pipeline order, each with its deal count and value. */
  stages: StageTotal[];
}

/** The overview's rows, read back by tag. A part with no rows reads as zero. */
export const parseOverview = (rows: string[][]): CrmOverview => {
  const one = (tag: string) =>
    rows
      .find(([rowTag]) => rowTag === tag)
      ?.slice(2)
      .map((value) => toNumber(value)) ?? [];
  const labelled = (tag: string) =>
    new Map(
      rows
        .filter(([rowTag]) => rowTag === tag)
        .map(([, label = "", ...values]) => [
          label,
          values.map((value) => toNumber(value)),
        ])
    );
  const [contacts = 0] = one("contacts");
  const [openDeals = 0, openValue = 0, weightedValue = 0] = one("open");
  const [wonThisMonthCount = 0, wonThisMonth = 0] = one("won");
  const [openTasks = 0, overdueTasks = 0] = one("tasks");
  const closed = labelled("closed");
  const stages = labelled("stage");
  return {
    stages: DEAL_STAGES.filter(isOpenStage).map((stage) => {
      const [deals = 0, value = 0] = stages.get(stage) ?? [];
      return { deals, stage, value };
    }),
    summary: {
      contacts,
      openDeals,
      openTasks,
      openValue,
      overdueTasks,
      weightedValue,
      winRate: winRate(
        closed.get("Won")?.[0] ?? 0,
        closed.get("Lost")?.[0] ?? 0
      ),
      wonThisMonth,
      wonThisMonthCount,
    },
  };
};

const DAYS_PER_WEEK = 7;

/** The Monday on or before `date`, as a local date. */
export const weekStart = (date: Date): Date => {
  // getDay: Sunday is 0. Monday-based weeks put Sunday at the end.
  const offset = (date.getDay() + DAYS_PER_WEEK - 1) % DAYS_PER_WEEK;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - offset);
};

/** `YYYY-MM-DD` as a local date, without the UTC shift `new Date(iso)` applies. */
export const fromIso = (iso: string): Date => {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year ?? 0, (month ?? 1) - 1, day ?? 1);
};

/**
 * Calls, emails and meetings per week for the last `weeks` weeks, this week
 * included. SQL groups by day; the weeks are built here, from calendar parts,
 * so a daylight-saving change never skips or repeats one.
 */
export const bucketConversations = (
  rows: string[][],
  weeks: number,
  now = new Date()
): ConversationWeek[] => {
  const thisWeek = weekStart(now);
  const buckets = new Map<string, ConversationWeek>();
  for (let index = weeks - 1; index >= 0; index -= 1) {
    const week = toIsoDate(
      new Date(
        thisWeek.getFullYear(),
        thisWeek.getMonth(),
        thisWeek.getDate() - index * DAYS_PER_WEEK
      )
    );
    buckets.set(week, { counts: { Call: 0, Email: 0, Meeting: 0 }, week });
  }
  for (const [date = "", type = "", times] of rows) {
    const bucket = buckets.get(toIsoDate(weekStart(fromIso(date))));
    if (bucket && (CONVERSATION_TYPES as readonly string[]).includes(type)) {
      bucket.counts[type as ConversationType] += toNumber(times);
    }
  }
  return [...buckets.values()];
};

/** Days without a completed activity before a contact with open deals goes quiet. */
export const QUIET_DAYS = 21;

/**
 * The contacts with open deals whose last completed activity was before
 * `since` (`YYYY-MM-DD`), or who have none; the longest-quiet first.
 */
export const quietContactKeys = (
  dealContacts: string[],
  lastActivity: Map<string, string>,
  since: string
): string[] =>
  dealContacts
    .filter((key) => (lastActivity.get(key) ?? "") < since)
    .toSorted((left, right) =>
      (lastActivity.get(left) ?? "").localeCompare(
        lastActivity.get(right) ?? ""
      )
    );

/** Each contact's latest completed activity, from the quiet-contacts SQL's `last` rows. */
export const lastActivityFrom = (rows: string[][]): Map<string, string> => {
  const latest = new Map<string, string>();
  // Rows are [tag, contact key, first, last, company, date].
  for (const row of rows) {
    const [tag, key] = row;
    const date = row.at(5);
    if (tag === "last" && key && date) {
      latest.set(key, date);
    }
  }
  return latest;
};

/** The FileMaker script that gathers the dashboard; see templates/crm/README.md. */
export const DASHBOARD_SCRIPT = "Get Dashboard ( dates ; limit )";

/** Weeks of conversations the chart shows, this week included. */
export const CHART_WEEKS = 12;

/** Rows per "needs attention" list, and recent activities shown. */
export const ATTENTION_LIMIT = 5;
export const RECENT_LIMIT = 8;

/** Follow-ups due the dashboard fetches, so its count is exact well past what it lists. */
const DUE_LIMIT = 100;

/**
 * The dates the dashboard script works from. The app passes them, so that
 * "today" is the same day the app shows; the script refuses anything that is
 * not a plain date.
 */
export const dashboardDates = (now = new Date()) => {
  const monday = weekStart(now);
  return {
    conversationStart: toIsoDate(
      new Date(
        monday.getFullYear(),
        monday.getMonth(),
        monday.getDate() - (CHART_WEEKS - 1) * DAYS_PER_WEEK
      )
    ),
    monthStart: toIsoDate(startOfMonth(now)),
    today: toIsoDate(now),
    todayFm: toFileMakerDate(now),
    winRateStart: toIsoDate(daysBefore(now, WIN_RATE_DAYS)),
  };
};

interface DashboardScriptData {
  overview?: string;
  conversations?: string;
  quiet?: string;
  dueNow?: DataApiPage;
  recent?: DataApiPage;
}

/**
 * What only FileMaker's SQL over every activity can say, in one call: open
 * and overdue task counts, conversations per week and each contact's last
 * activity. The script also returns the follow-ups due and the latest
 * activity; their rows go to the activities collection, which then shows
 * them with no call of its own, and only their keys are kept here.
 */
const fetchDashboard = async (now = new Date()) => {
  const data = await callScript<DashboardScriptData>(DASHBOARD_SCRIPT, {
    ...dashboardDates(now),
    limit: DUE_LIMIT,
    recentLimit: RECENT_LIMIT,
  });
  const due = recordsFrom(ZActivity, data.dueNow).map(toActivityItem);
  const recent = recordsFrom(ZActivity, data.recent).map(toActivityItem);
  rememberActivities([...due, ...recent]);
  const { summary } = parseOverview(parseSqlRows(data.overview));
  return {
    conversations: bucketConversations(
      parseSqlRows(data.conversations),
      CHART_WEEKS,
      now
    ),
    dueCount: foundCountOf(data.dueNow),
    dueKeys: due.map((item) => item.ID),
    lastActivity: lastActivityFrom(parseSqlRows(data.quiet)),
    recentKeys: recent.map((item) => item.ID),
    tasks: { open: summary.openTasks, overdue: summary.overdueTasks },
  };
};

export type Dashboard = Awaited<ReturnType<typeof fetchDashboard>>;

export const dashboardQueries = {
  /**
   * The dashboard's SQL figures and lists. Activity writes mark it stale
   * (src/data/freshness.ts); the deal figures are live and never need it.
   */
  page: () =>
    queryOptions({
      queryFn: () => fetchDashboard(),
      queryKey: [...queryRoots.dashboard, "page"],
    }),
};

export interface DealFigures {
  openDeals: number;
  openValue: number;
  /** FileMaker's `AmountWeighted_calc`, summed. */
  weightedValue: number;
  wonThisMonth: number;
  wonThisMonthCount: number;
  winRate?: number;
  stages: StageTotal[];
}

const sumDeals = (items: DealItem[], field: "Amount" | "AmountWeighted_calc") =>
  items.reduce((total, deal) => total + toNumber(deal[field]), 0);

/** The deal figures, from deals as they stand. Pure, for the tests. */
export const dealFigures = (
  deals: DealItem[],
  now = new Date()
): DealFigures => {
  const { monthStart, winRateStart } = dashboardDates(now);
  const open = deals.filter((deal) => isOpenStage(deal.Stage));
  const won = deals.filter((deal) => deal.Stage === "Won");
  const wonMonth = won.filter((deal) => deal.closedIso >= monthStart);
  const recently = (deal: DealItem) => deal.closedIso >= winRateStart;
  return {
    openDeals: open.length,
    openValue: sumDeals(open, "Amount"),
    stages: DEAL_STAGES.filter(isOpenStage).map((stage) => {
      const inStage = open.filter((deal) => deal.Stage === stage);
      return {
        deals: inStage.length,
        stage,
        value: sumDeals(inStage, "Amount"),
      };
    }),
    weightedValue: sumDeals(open, "AmountWeighted_calc"),
    winRate: winRate(
      won.filter(recently).length,
      deals.filter((deal) => deal.Stage === "Lost" && recently(deal)).length
    ),
    wonThisMonth: sumDeals(wonMonth, "Amount"),
    wonThisMonthCount: wonMonth.length,
  };
};

/**
 * The deal figures, live: a deal dragged to Won changes the pipeline, the
 * month's wins and the win rate before FileMaker answers.
 */
export const useDealFigures = () => {
  const { data, isLoading } = useLiveQuery({
    query: (q) => q.from({ deal: dealsCollection }),
  });
  return { figures: data ? dealFigures(data) : undefined, isLoading };
};

/** How many contacts there are, live. */
export const useContactCount = () => {
  const { data, isLoading } = useLiveQuery({
    query: (q) =>
      q
        .from({ contact: contactsCollection })
        .select(({ contact }) => ({ total: count(contact.PrimaryKey) })),
  });
  return { count: data?.[0]?.total ?? (isLoading ? undefined : 0), isLoading };
};

/**
 * Contacts with an open deal and no completed activity for three weeks, the
 * longest quiet first: the open deals are live, the last-activity dates
 * FileMaker's.
 */
export const useQuietContacts = (
  lastActivity: Map<string, string> | undefined,
  limit = ATTENTION_LIMIT
) => {
  const now = useToday();
  const { data: open } = useLiveQuery({
    query: (q) =>
      q
        .from({ deal: dealsCollection })
        .where(({ deal }) =>
          inArray(deal.Stage, DEAL_STAGES.filter(isOpenStage))
        )
        .select(({ deal }) => ({ key: deal.ID_Contact })),
  });
  if (!(lastActivity && open)) {
    return;
  }
  const keys = quietContactKeys(
    [...new Set(open.map((row) => row.key))],
    lastActivity,
    toIsoDate(daysBefore(now, QUIET_DAYS))
  );
  return {
    contacts: keys.slice(0, limit).flatMap((key) => {
      const contact = contactsCollection.get(key);
      return contact ? [{ contact, lastActivity: lastActivity.get(key) }] : [];
    }),
    total: keys.length,
  };
};
