import { queryOptions } from "@tanstack/react-query";

import { runSql } from "@/lib/filemaker";
import { LAST_CONTACTED_KEY } from "@/lib/query-keys";

import { queryClient } from "./query-client";
import { lastContactedFrom, loadRecords, RECORDS_KEY } from "./records";

/**
 * Each contact's latest completed activity, as one SQL aggregate over the
 * whole Activity table. Activities sync on demand, so the client never holds
 * them all. `Get CRM Records` computes it in the same call as the records and
 * seeds this query, so the first visit to the contacts or companies list
 * costs nothing; after an activity write it is asked for on its own.
 */
/**
 * While the records call is on its way, or before it has run, its answer
 * includes this, so wait for it rather than ask FileMaker separately. After
 * that, only an activity write makes this stale, and then it asks on its own.
 */
const fetchLastContacted = async (): Promise<Map<string, string>> => {
  const recordsPending =
    queryClient.isFetching({ queryKey: RECORDS_KEY }) > 0 ||
    queryClient.getQueryData(RECORDS_KEY) === undefined;
  if (recordsPending) {
    const records = await loadRecords();
    return records.lastContacted;
  }
  return lastContactedFrom(
    await runSql(
      `SELECT "ID_Contact", MAX("Date_Activity") FROM "Activity" WHERE "Done" = 1 GROUP BY "ID_Contact"`
    )
  );
};

export const summaryQueries = {
  lastContacted: () =>
    queryOptions({
      queryFn: fetchLastContacted,
      queryKey: LAST_CONTACTED_KEY,
      staleTime: 5 * 60_000,
    }),
};
