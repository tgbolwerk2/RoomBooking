import type { TActivity } from "@/config/schemas/filemaker/Activity";
import {
  daysFromToday,
  formatRelativeDate,
  formatRelativePhrase,
} from "@/lib/format";

/**
 * The kinds of activity, mirroring the file's `ActivityType` value list. The
 * list in FileMaker decides what the form offers; these drive icons and the
 * conversation chart, and an unknown type still works everywhere.
 */
export const ACTIVITY_TYPES = [
  "Call",
  "Email",
  "Meeting",
  "Note",
  "Task",
] as const;

export type ActivityType = (typeof ACTIVITY_TYPES)[number];

/** The kinds that are a conversation with someone, charted on the dashboard. */
export const CONVERSATION_TYPES = ["Call", "Email", "Meeting"] as const;

export type ConversationType = (typeof CONVERSATION_TYPES)[number];

/** Number fields arrive as a number or "" — 1 is done, anything else is not. */
export const isDone = (activity: Pick<TActivity, "Done">): boolean =>
  Number(activity.Done) === 1;

export type DueState =
  | "done"
  | "later"
  | "no-date"
  | "overdue"
  | "today"
  | "this-week";

const DAYS_PER_WEEK = 7;

/** Where a planned activity stands against its date. */
export const dueState = (
  activity: Pick<TActivity, "Date_Activity" | "Done">,
  now = new Date()
): DueState => {
  if (isDone(activity)) {
    return "done";
  }
  const days = daysFromToday(activity.Date_Activity, now);
  if (days === undefined) {
    return "no-date";
  }
  if (days < 0) {
    return "overdue";
  }
  if (days === 0) {
    return "today";
  }
  return days < DAYS_PER_WEEK ? "this-week" : "later";
};

/**
 * When a planned activity is due, as a phrase: "Due today", "Due tomorrow",
 * "Due in 3 days", "Due Oct 20, 2026", "Overdue · 2 days ago" or "Someday".
 */
export const dueText = (
  activity: Pick<TActivity, "Date_Activity" | "Done">,
  now = new Date()
): string => {
  const state = dueState(activity, now);
  const when = formatRelativeDate(activity.Date_Activity, now);
  const phrase = formatRelativePhrase(activity.Date_Activity, now);
  switch (state) {
    case "done": {
      return "Done";
    }
    case "no-date": {
      return "Someday";
    }
    case "overdue": {
      return `Overdue · ${when}`;
    }
    case "today": {
      return "Due today";
    }
    default: {
      return `Due ${phrase}`;
    }
  }
};

const DEFAULT_SUBJECTS: Partial<Record<string, (contact: string) => string>> = {
  Call: (contact: string) => `Call with ${contact}`,
  Email: (contact: string) => `Email to ${contact}`,
  Meeting: (contact: string) => `Meeting with ${contact}`,
  Note: (contact: string) => `Note about ${contact}`,
};

/**
 * A subject for an activity saved without one: "Call with Ada Lovelace",
 * "Note about Ada Lovelace". A task needs a real subject, so it gets none.
 */
export const defaultSubject = (
  type: string,
  contact: string
): string | undefined => DEFAULT_SUBJECTS[type]?.(contact);

const ACTIVITY_TYPE_LABELS: Partial<Record<string, string>> = {
  Call: "Call",
  Email: "Email",
  Meeting: "Meeting",
  Note: "Note",
  Task: "Task",
};

/** How a stored activity type reads on screen. */
export const activityTypeLabel = (type: string): string =>
  ACTIVITY_TYPE_LABELS[type] ?? type;

/**
 * The fields that change when an activity is ticked off or reopened: done
 * stamps the completion date, reopening clears it.
 */
export const completion = (
  done: boolean,
  today: string
): Pick<TActivity, "Date_Completed" | "Done"> =>
  done ? { Date_Completed: today, Done: 1 } : { Date_Completed: "", Done: 0 };
