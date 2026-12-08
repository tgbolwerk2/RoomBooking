import { ZAddresses } from "@/config/schemas/filemaker/Addresses";
import { ZContacts } from "@/config/schemas/filemaker/Contacts";
import { ZDeal } from "@/config/schemas/filemaker/Deal";
import { ZEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import { ZPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import { parseSqlRows } from "@/lib/filemaker";
import { callScript, foundCountOf, recordsFrom } from "@/lib/fm-script";
import type { DataApiPage } from "@/lib/fm-script";
import { FRESH_COPY_KEY, LAST_CONTACTED_KEY } from "@/lib/query-keys";

import {
  toAddressItem,
  toContactItem,
  toDealItem,
  toEmailItem,
  toPhoneItem,
} from "./items";
import { queryClient } from "./query-client";

/** Rows of contact key and date, as a map. */
export const lastContactedFrom = (rows: string[][]): Map<string, string> =>
  new Map(
    rows
      .filter(([key, date]) => key && date)
      .map(([key = "", date = ""]) => [key, date])
  );

/** The FileMaker script that loads the eager tables; see the README. */
export const RECORDS_SCRIPT = "Get CRM Records ( limit )";

/** Records per table the eager load asks for. */
export const RECORD_LIMIT = 5000;

interface RecordsScriptData {
  lastContacted?: string;
  freshCopy?: boolean;
  contacts?: DataApiPage;
  phones?: DataApiPage;
  emails?: DataApiPage;
  addresses?: DataApiPage;
  deals?: DataApiPage;
}

const warnIfTruncated = (table: string, page: DataApiPage | undefined) => {
  const found = foundCountOf(page);
  const returned = page?.data?.length ?? 0;
  if (found > returned) {
    console.warn(
      `[crm] ${table}: FileMaker has ${found} records and returned ${returned}; raise RECORD_LIMIT or move ${table} to on-demand sync.`
    );
  }
};

const fetchRecords = async () => {
  const data = await callScript<RecordsScriptData>(RECORDS_SCRIPT, {
    limit: RECORD_LIMIT,
  });
  const { lastContacted, freshCopy, ...tables } = data;
  for (const [table, page] of Object.entries(tables)) {
    warnIfTruncated(table, page);
  }
  const contacted = lastContactedFrom(parseSqlRows(lastContacted));
  // The same call answers the last-contacted query; seed it.
  queryClient.setQueryData(LAST_CONTACTED_KEY, contacted);
  // And it says whether this is a fresh copy, so startup costs no extra call.
  queryClient.setQueryData(FRESH_COPY_KEY, freshCopy === true);
  return {
    addresses: recordsFrom(ZAddresses, data.addresses).map(toAddressItem),
    contacts: recordsFrom(ZContacts, data.contacts).map(toContactItem),
    deals: recordsFrom(ZDeal, data.deals).map(toDealItem),
    emails: recordsFrom(ZEmailAddresses, data.emails).map(toEmailItem),
    lastContacted: contacted,
    phones: recordsFrom(ZPhoneNumbers, data.phones).map(toPhoneItem),
  };
};

export const RECORDS_KEY = ["crm", "records"] as const;

/**
 * The five eager collections start together, so their five query functions
 * share one call: `fetchQuery` with no freshness window hands concurrent
 * callers the request already in flight, and asks again only when called
 * again later (an explicit refetch).
 */
export const loadRecords = () =>
  queryClient.fetchQuery({
    queryFn: fetchRecords,
    queryKey: RECORDS_KEY,
    staleTime: 0,
  });
