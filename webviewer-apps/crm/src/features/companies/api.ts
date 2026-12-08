import { count, eq, not, useLiveQuery } from "@tanstack/react-db";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { contactsCollection, dealsCollection } from "@/data/collections";
import { summaryQueries } from "@/data/summaries";
import { isOpenStage } from "@/features/deals/stages";
import { toNumber } from "@/lib/filemaker";

/**
 * A company is the `Company` text its contacts share. The starter file keeps
 * it on each contact, with a value list of the names in use, so a company has
 * no record of its own and every figure here is a rollup: a live query over
 * the contacts and deals collections, and last activity from FileMaker's
 * last-contacted aggregate.
 */
export interface CompanySummary {
  name: string;
  contacts: number;
  openDeals: number;
  openValue: number;
  wonValue: number;
  /** `YYYY-MM-DD` of the latest completed activity with anyone there. */
  lastActivity?: string;
}

/**
 * Every company with its figures. People are a live groupBy over contacts;
 * pipeline and won value are summed over the live deals; last activity is the
 * newest of its people's last-contacted dates. No FileMaker call of its own.
 */
export const useCompanies = () => {
  const people = useLiveQuery({
    query: (q) =>
      q
        .from({ contact: contactsCollection })
        .where(({ contact }) => not(eq(contact.Company, "")))
        .groupBy(({ contact }) => contact.Company)
        .select(({ contact }) => ({
          contacts: count(contact.PrimaryKey),
          name: contact.Company,
        })),
  });
  const deals = useLiveQuery({
    query: (q) =>
      q
        .from({ deal: dealsCollection })
        .where(({ deal }) => not(eq(deal["Contacts::Company"], ""))),
  });
  const contacts = useLiveQuery({
    query: (q) =>
      q
        .from({ contact: contactsCollection })
        .where(({ contact }) => not(eq(contact.Company, "")))
        .select(({ contact }) => ({
          company: contact.Company,
          key: contact.PrimaryKey,
        })),
  });
  const lastContacted = useQuery(summaryQueries.lastContacted());

  const data = useMemo(() => {
    if (!people.data) {
      return;
    }
    const byName = new Map<string, CompanySummary>(
      people.data.map((row) => [
        row.name,
        {
          contacts: row.contacts,
          name: row.name,
          openDeals: 0,
          openValue: 0,
          wonValue: 0,
        },
      ])
    );
    for (const deal of deals.data ?? []) {
      const company = byName.get(deal["Contacts::Company"]);
      if (!company) {
        continue;
      }
      if (isOpenStage(deal.Stage)) {
        company.openDeals += 1;
        company.openValue += toNumber(deal.Amount);
      } else if (deal.Stage === "Won") {
        company.wonValue += toNumber(deal.Amount);
      }
    }
    for (const contact of contacts.data ?? []) {
      const date = lastContacted.data?.get(contact.key);
      const company = byName.get(contact.company);
      if (company && date && date > (company.lastActivity ?? "")) {
        company.lastActivity = date;
      }
    }
    return [...byName.values()];
  }, [people.data, deals.data, contacts.data, lastContacted.data]);

  return { data, isLoading: people.isLoading };
};

export const COMPANY_SORTS = [
  "name",
  "contacts",
  "openValue",
  "wonValue",
  "lastActivity",
] as const;

export type CompanySort = (typeof COMPANY_SORTS)[number];

/**
 * Companies matching `search`, in the chosen order. Ties fall back to the
 * name, so the order never depends on what SQL returned first.
 */
export const sortCompanies = (
  companies: CompanySummary[],
  sort: CompanySort,
  dir: "asc" | "desc",
  search = ""
): CompanySummary[] => {
  const term = search.trim().toLowerCase();
  const sign = dir === "desc" ? -1 : 1;
  const value = (company: CompanySummary): number | string => {
    if (sort === "name") {
      return company.name.toLowerCase();
    }
    if (sort === "lastActivity") {
      return company.lastActivity ?? "";
    }
    return company[sort];
  };
  return companies
    .filter((company) => !term || company.name.toLowerCase().includes(term))
    .toSorted((left, right) => {
      const a = value(left);
      const b = value(right);
      const order =
        typeof a === "number" && typeof b === "number"
          ? a - b
          : String(a).localeCompare(String(b));
      return order === 0 ? left.name.localeCompare(right.name) : sign * order;
    });
};
