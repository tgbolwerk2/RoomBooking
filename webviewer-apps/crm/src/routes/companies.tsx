import { getRouteApi, Link } from "@tanstack/react-router";
import { Building2Icon, UserPlusIcon } from "lucide-react";
import { useCallback } from "react";

import { PageHeader } from "@/components/page-header";
import { PaginationBar } from "@/components/pagination-bar";
import { QueryError } from "@/components/query-error";
import { SearchInput } from "@/components/search-input";
import { ariaSort, SortableHeader } from "@/components/sortable-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { contactsCollection } from "@/data/collections";
import { useCrmActions } from "@/features/actions/crm-actions";
import { useCompanies, sortCompanies } from "@/features/companies/api";
import type { CompanySort } from "@/features/companies/api";
import type { CompanySearch } from "@/features/companies/search";
import { EmptyCrm } from "@/features/sample-data/empty-crm";
import { useSearchText } from "@/hooks/use-search-text";
import { isoToFileMakerDate } from "@/lib/filemaker";
import {
  formatCurrencyShort,
  formatNumber,
  formatRelativeDate,
} from "@/lib/format";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const paginationCompanies = {
  none: "No companies",
  range: (first: string, last: string, total: string) =>
    `${first}–${last} of ${total} companies`,
};

const route = getRouteApi("/companies");

const PAGE_SIZE = 25;

/** Numbers read best largest first; names and dates the natural way round. */
const FIRST_DIRECTION: Record<CompanySort, "asc" | "desc"> = {
  contacts: "desc",
  lastActivity: "desc",
  name: "asc",
  openValue: "desc",
  wonValue: "desc",
};

/** Clicking the active column flips it; a new column starts its natural way. */
const nextDirection = (search: CompanySearch, sort: CompanySort) => {
  if (search.sort !== sort) {
    return FIRST_DIRECTION[sort];
  }
  return search.dir === "asc" ? "desc" : "asc";
};

export const CompaniesPage = () => {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const actions = useCrmActions();
  // A live rollup over the contacts and deals in memory.
  const rollup = useCompanies();
  const companies = {
    data: rollup.data,
    error: contactsCollection.utils.lastError,
    isError: contactsCollection.utils.isError,
    isPending: rollup.isLoading,
    refetch: () => contactsCollection.utils.refetch(),
  };

  const update = useCallback(
    (changes: Partial<CompanySearch>) => {
      navigate({
        replace: true,
        search: (previous) => ({ ...previous, page: 1, ...changes }),
      });
    },
    [navigate]
  );
  const commitText = useCallback(
    (q: string | undefined) => update({ q }),
    [update]
  );
  const [text, setText] = useSearchText(search.q, commitText);

  const sorted = sortCompanies(
    companies.data ?? [],
    search.sort,
    search.dir,
    search.q
  );
  const page = sorted.slice(
    (search.page - 1) * PAGE_SIZE,
    search.page * PAGE_SIZE
  );
  const header = (sort: CompanySort, label: string, align?: "end") => ({
    "aria-sort": ariaSort(search.sort === sort, search.dir),
    children: (
      <SortableHeader
        active={search.sort === sort}
        align={align}
        direction={search.dir}
        onSort={() =>
          update({
            dir: nextDirection(search, sort),
            sort,
          })
        }
      >
        {label}
      </SortableHeader>
    ),
  });

  if (companies.data?.length === 0) {
    return (
      <>
        <PageHeader title="Companies" />
        <EmptyCrm />
      </>
    );
  }

  return (
    <>
      <PageHeader
        actions={
          <Button onClick={() => actions.newContact()}>
            <UserPlusIcon data-icon="inline-start" />
            New contact
          </Button>
        }
        description="Every organization your contacts work for, with its pipeline and history."
        title="Companies"
      />

      <SearchInput
        label="Search companies"
        onChange={setText}
        placeholder="Company name…"
        value={text}
      />

      {companies.isError ? (
        <QueryError
          error={companies.error}
          onRetry={() => companies.refetch()}
        />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead {...header("name", "Company")} />
                <TableHead
                  {...header("contacts", "People", "end")}
                  className="text-right"
                />
                <TableHead
                  {...header("openValue", "Open pipeline", "end")}
                  className="hidden text-right sm:table-cell"
                />
                <TableHead
                  {...header("wonValue", "Won", "end")}
                  className="hidden text-right md:table-cell"
                />
                <TableHead
                  {...header("lastActivity", "Last activity")}
                  className="hidden lg:table-cell"
                />
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.isPending ? (
                <TableRow>
                  <TableCell colSpan={5}>
                    <Skeleton className="h-32" />
                  </TableCell>
                </TableRow>
              ) : (
                page.map((company) => (
                  <TableRow key={company.name}>
                    <TableCell className="max-w-72">
                      <Link
                        className="flex items-center gap-3 font-medium hover:underline"
                        params={{ company: company.name }}
                        to="/companies/$company"
                      >
                        <span
                          aria-hidden
                          className="bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-md"
                        >
                          <Building2Icon className="size-4" />
                        </span>
                        <span className="truncate">{company.name}</span>
                      </Link>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatNumber(company.contacts)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {company.openDeals > 0 ? (
                        <>
                          {formatCurrencyShort(company.openValue)}
                          <span className="text-muted-foreground block text-xs">
                            {count(company.openDeals, "deal", "deals")}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {company.wonValue > 0 ? (
                        formatCurrencyShort(company.wonValue)
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden lg:table-cell">
                      {company.lastActivity
                        ? formatRelativeDate(
                            isoToFileMakerDate(company.lastActivity)
                          )
                        : "Never"}
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          {companies.data && sorted.length === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Building2Icon />
                </EmptyMedia>
                <EmptyTitle>No companies match</EmptyTitle>
                <EmptyDescription>Try a different search.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
        </Card>
      )}

      {sorted.length > 0 ? (
        <PaginationBar
          text={paginationCompanies}
          onPageChange={(next) =>
            navigate({ search: (previous) => ({ ...previous, page: next }) })
          }
          page={search.page}
          pageSize={PAGE_SIZE}
          total={sorted.length}
        />
      ) : null}
    </>
  );
};
