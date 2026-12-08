import { LAST_CONTACTED_KEY, queryRoots } from "@/lib/query-keys";

import type { ActivityItem } from "./items";
import { queryClient } from "./query-client";

/**
 * What a write makes stale, and nothing more. Figures that come from the
 * eager collections (pipeline, deal totals, contact counts, companies) are
 * live queries and never go stale. The rest are SQL aggregates over the whole
 * file, computed by FileMaker, and are marked stale here so they refetch when
 * on screen and on the next visit otherwise.
 */

/** One activity as it was and as FileMaker now has it; absent when created or deleted. */
export interface ActivityChange {
  before?: ActivityItem;
  after?: ActivityItem;
}

/** The (contact, date) an activity counts towards last-contacted, if any. */
const contactedOn = (activity?: ActivityItem) =>
  activity?.Done === 1 && activity.dateIso && activity.ID_Contact
    ? { contact: activity.ID_Contact, date: activity.dateIso }
    : undefined;

/**
 * Whether a change can only move a contact's last-contacted date forward:
 * the activity was not counted before, or still counts for the same contact
 * on the same day or later. Reopening, deleting or back-dating a completed
 * activity can move it back, which only FileMaker's MAX() can tell.
 */
const onlyMovesForward = ({ after, before }: ActivityChange) => {
  const was = contactedOn(before);
  if (!was) {
    return true;
  }
  const now = contactedOn(after);
  return now?.contact === was.contact && now.date >= was.date;
};

/**
 * Bring last-contacted dates up to date. A tick-off, the common case, is
 * applied to the cached map here, which spares a SQL call over the whole
 * Activity table; anything that may move a date back marks it stale.
 */
const updateLastContacted = (changes?: ActivityChange[]) => {
  const cached =
    queryClient.getQueryData<Map<string, string>>(LAST_CONTACTED_KEY);
  if (!cached) {
    return;
  }
  if (!changes?.every(onlyMovesForward)) {
    void queryClient.invalidateQueries({ queryKey: queryRoots.summaries });
    return;
  }
  const next = new Map(cached);
  for (const { after } of changes) {
    const now = contactedOn(after);
    if (now && now.date > (next.get(now.contact) ?? "")) {
      next.set(now.contact, now.date);
    }
  }
  queryClient.setQueryData(LAST_CONTACTED_KEY, next);
};

/**
 * Activities feed the dashboard's task figures, conversations and quiet
 * list, and last-contacted dates. Without `changes`, what changed is not
 * known, so everything they feed is marked stale.
 */
export const afterActivityWrite = (changes?: ActivityChange[]) => {
  void queryClient.invalidateQueries({ queryKey: queryRoots.dashboard });
  updateLastContacted(changes);
};

/** A deleted contact's last-contacted date goes with it. */
export const forgetLastContacted = (contactKey: string) => {
  const cached =
    queryClient.getQueryData<Map<string, string>>(LAST_CONTACTED_KEY);
  if (cached?.has(contactKey)) {
    const next = new Map(cached);
    next.delete(contactKey);
    queryClient.setQueryData(LAST_CONTACTED_KEY, next);
  }
};

/** A new or deleted contact changes the dashboard's quiet list. */
export const afterContactWrite = () => {
  void queryClient.invalidateQueries({ queryKey: queryRoots.dashboard });
};
