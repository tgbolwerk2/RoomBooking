import { fmFetch } from "@adk/fmdapi";
import { queryOptions, useQuery } from "@tanstack/react-query";

import { checkScriptResult } from "@/lib/fm-script";
import { queryRoots } from "@/lib/query-keys";

/** The FileMaker script that reads value lists; see templates/crm/README.md. */
export const VALUE_LIST_SCRIPT = "Get Value List Items ( names )";

/**
 * The value lists the app offers as choices. The first four are the starter's
 * own; the rest were added for deals, activities and contact status.
 */
export const VALUE_LISTS = [
  "Phone Type",
  "Email Type",
  "Address Type",
  "Title",
  "ContactStatus",
  "DealStage",
  "ActivityType",
] as const;

export type ValueListName = (typeof VALUE_LISTS)[number];

export type ValueLists = Record<ValueListName, string[]>;

interface ValueListResult {
  errorCode?: number;
  message?: string;
  data?: Record<string, unknown>;
}

/** A custom list's "-" entries are menu separators, not values. */
const SEPARATOR = "-";

/** The usable items of one list as the script returned it. */
export const cleanItems = (items: unknown): string[] =>
  Array.isArray(items)
    ? [
        ...new Set(
          items
            .map((item) => String(item).trim())
            .filter((item) => item && item !== SEPARATOR)
        ),
      ]
    : [];

export const fetchValueLists = async (): Promise<ValueLists> => {
  const result = (await fmFetch(VALUE_LIST_SCRIPT, {
    names: VALUE_LISTS,
  })) as ValueListResult | undefined;
  const checked = checkScriptResult(VALUE_LIST_SCRIPT, result);
  return Object.fromEntries(
    VALUE_LISTS.map((name) => [name, cleanItems(checked.data?.[name])])
  ) as ValueLists;
};

export const valueListQueries = {
  all: () =>
    queryOptions({
      queryFn: fetchValueLists,
      queryKey: [...queryRoots.valueLists],
      // Value lists change with the schema, not with the records.
      staleTime: Number.POSITIVE_INFINITY,
    }),
};

/**
 * One value list's items, plus `current` when a record holds a value the list
 * no longer offers, so editing that record never silently changes it.
 */
export const useValueList = (name: ValueListName, current?: string) => {
  const lists = useQuery(valueListQueries.all());
  const items = lists.data?.[name] ?? [];
  const value = current?.trim();
  return value && !items.includes(value) ? [...items, value] : items;
};
