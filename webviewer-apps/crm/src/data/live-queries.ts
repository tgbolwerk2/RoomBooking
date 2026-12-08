import { and, createLiveQueryCollection, eq } from "@tanstack/react-db";

import { activitiesCollection } from "./collections";

/**
 * Live queries a route loader preloads and its page then reads, one per
 * contact or company. Activities sync on demand, so preloading the
 * collection itself would do nothing: the subset a page shows is preloaded
 * through the very live query that page subscribes to.
 */

type ActivityLive = ReturnType<typeof contactActivitiesLive>;

const byContact = new Map<string, ActivityLive>();
const byCompany = new Map<string, ActivityLive>();

/** Keep a page's subset ready for a minute after leaving, for Back. */
const GC_TIME = 60_000;

const contactActivitiesLive = (contactKey: string) =>
  createLiveQueryCollection({
    gcTime: GC_TIME,
    query: (q) =>
      q
        .from({ activity: activitiesCollection })
        .where(({ activity }) => eq(activity.ID_Contact, contactKey))
        .orderBy(({ activity }) => activity.dateIso, "desc")
        .orderBy(({ activity }) => activity.createdIso, "desc"),
  });

const companyActivitiesLive = (company: string) =>
  createLiveQueryCollection({
    gcTime: GC_TIME,
    query: (q) =>
      q
        .from({ activity: activitiesCollection })
        .where(({ activity }) =>
          and(eq(activity["Contacts::Company"], company), eq(activity.Done, 1))
        )
        .orderBy(({ activity }) => activity.dateIso, "desc")
        .orderBy(({ activity }) => activity.createdIso, "desc"),
  });

const memo = (
  cache: Map<string, ActivityLive>,
  key: string,
  build: (key: string) => ActivityLive
) => {
  const existing = cache.get(key);
  if (existing && existing.status !== "cleaned-up") {
    return existing;
  }
  const created = build(key);
  cache.set(key, created);
  return created;
};

/** A contact's whole history and plans, newest first. */
export const contactActivities = (contactKey: string) =>
  memo(byContact, contactKey, contactActivitiesLive);

/** Everyone's completed history at one company, newest first. */
export const companyActivities = (company: string) =>
  memo(byCompany, company, companyActivitiesLive);

export const forgetLiveQueries = async () => {
  await Promise.all(
    [...byContact.values(), ...byCompany.values()].map((live) => live.cleanup())
  );
  byContact.clear();
  byCompany.clear();
};
