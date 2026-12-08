import { useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { UserPlusIcon } from "lucide-react";
import { useCallback } from "react";

import { FilterSelect } from "@/components/filter-select";
import { PageHeader } from "@/components/page-header";
import { PaginationBar } from "@/components/pagination-bar";
import { QueryError } from "@/components/query-error";
import { SearchInput } from "@/components/search-input";
import { ariaSort, SortableHeader } from "@/components/sortable-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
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
import { summaryQueries } from "@/data/summaries";
import { useCrmActions } from "@/features/actions/crm-actions";
import {
  CONTACTS_PAGE_SIZE,
  useCompanyNames,
  useContactList,
} from "@/features/contacts/api";
import type {
  ContactActivitySummary,
  ContactSort,
} from "@/features/contacts/api";
import { ContactActionsMenu } from "@/features/contacts/contact-actions-menu";
import { ContactAvatar } from "@/features/contacts/contact-avatar";
import { contactName, statusLabel } from "@/features/contacts/contact-name";
import { ContactStatusBadge } from "@/features/contacts/contact-status-badge";
import { DeleteContactDialog } from "@/features/contacts/delete-contact-dialog";
import type { ContactSearch } from "@/features/contacts/search";
import type { ContactItem } from "@/features/contacts/types";
import { useOpenDealTotals } from "@/features/deals/api";
import { EmptyCrm } from "@/features/sample-data/empty-crm";
import { useValueList } from "@/features/value-lists/api";
import { useDeleteTarget } from "@/hooks/use-delete-target";
import { useSearchText } from "@/hooks/use-search-text";
import { isoToFileMakerDate } from "@/lib/filemaker";
import { formatCurrencyShort, formatRelativeDate } from "@/lib/format";

const paginationContacts = {
  none: "No contacts",
  range: (first: string, last: string, total: string) =>
    `${first}–${last} of ${total} contacts`,
};

const route = getRouteApi("/contacts");

const SKELETON_KEYS = Array.from(
  { length: 8 },
  (_, index) => `skeleton-${index}`
);

const COLUMNS = 7;

const ContactRow = ({
  contact,
  onDelete,
  summary,
}: {
  contact: ContactItem;
  summary?: ContactActivitySummary;
  onDelete: (contact: ContactItem) => void;
}) => {
  const navigate = route.useNavigate();
  const fields = contact;
  const email = fields["Email Addresses::Address"];
  const phone = fields["Phone Numbers::Number"];
  // A contact FileMaker is still creating has no record id to open yet.
  const saved = Boolean(contact.recordId);
  const open = () => {
    if (saved) {
      void navigate({
        params: { recordId: contact.recordId },
        to: "/contacts/$recordId",
      });
    }
  };

  return (
    <TableRow className={saved ? "cursor-pointer" : undefined} onClick={open}>
      <TableCell className="max-w-72">
        <div className="flex items-center gap-3">
          <ContactAvatar contact={fields} />
          <div className="min-w-0">
            {saved ? (
              <Link
                className="block truncate font-medium hover:underline"
                onClick={(event) => event.stopPropagation()}
                params={{ recordId: contact.recordId }}
                to="/contacts/$recordId"
              >
                {contactName(fields)}
              </Link>
            ) : (
              <span className="block truncate font-medium">
                {contactName(fields)}
              </span>
            )}
            <span className="text-muted-foreground block truncate text-xs">
              {fields["Job Title"] || email || " "}
            </span>
          </div>
        </div>
      </TableCell>
      <TableCell className="hidden max-w-48 md:table-cell">
        {fields.Company ? (
          <Link
            className="block truncate hover:underline"
            onClick={(event) => event.stopPropagation()}
            params={{ company: fields.Company }}
            to="/companies/$company"
          >
            {fields.Company}
          </Link>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="hidden max-w-56 lg:table-cell">
        <span className="block truncate">{email || "—"}</span>
        <span className="text-muted-foreground block truncate text-xs tabular-nums">
          {phone}
        </span>
      </TableCell>
      <TableCell className="hidden sm:table-cell">
        <ContactStatusBadge status={fields.Status} />
      </TableCell>
      <TableCell className="text-muted-foreground hidden xl:table-cell">
        {summary?.lastContacted
          ? formatRelativeDate(isoToFileMakerDate(summary.lastContacted))
          : "Never"}
      </TableCell>
      <TableCell className="hidden text-right tabular-nums sm:table-cell">
        {summary && summary.openDeals > 0 ? (
          formatCurrencyShort(summary.openValue)
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell>
        <ContactActionsMenu contact={contact} onDelete={onDelete} />
      </TableCell>
    </TableRow>
  );
};

interface ToolbarProps {
  search: ContactSearch;
  text: string;
  onTextChange: (text: string) => void;
  update: (changes: Partial<ContactSearch>) => void;
  hasFilters: boolean;
  onClear: () => void;
}

const ContactsToolbar = ({
  hasFilters,
  onClear,
  onTextChange,
  search,
  text,
  update,
}: ToolbarProps) => {
  const companies = useCompanyNames();
  const statuses = useValueList("ContactStatus");
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <SearchInput
        label="Search contacts"
        onChange={onTextChange}
        placeholder="Name, company, email or phone…"
        value={text}
      />
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          allLabel="All statuses"
          label="Status"
          onChange={(status) => update({ status })}
          optionLabel={statusLabel}
          options={statuses}
          value={search.status}
        />
        <FilterSelect
          allLabel="All companies"
          label="Company"
          onChange={(company) => update({ company })}
          options={companies}
          value={search.company}
        />
        {hasFilters ? (
          <Button onClick={onClear} size="sm" variant="ghost">
            Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
};

const ContactsTable = ({
  onClear,
  onDelete,
  onSort,
  search,
}: {
  search: ContactSearch;
  onSort: (sort: ContactSort) => void;
  onClear: () => void;
  onDelete: (contact: ContactItem) => void;
}) => {
  const contacts = useContactList(search);
  const openDeals = useOpenDealTotals();
  const lastContacted = useQuery({
    ...summaryQueries.lastContacted(),
  });

  if (contacts.isError) {
    return (
      <QueryError error={contacts.error} onRetry={() => contacts.retry()} />
    );
  }

  const header = (sort: ContactSort, label: string) => ({
    "aria-sort": ariaSort(search.sort === sort, search.dir),
    children: (
      <SortableHeader
        active={search.sort === sort}
        direction={search.dir}
        onSort={() => onSort(sort)}
      >
        {label}
      </SortableHeader>
    ),
  });

  return (
    <Card className="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead {...header("name", "Name")} />
            <TableHead
              {...header("company", "Company")}
              className="hidden md:table-cell"
            />
            <TableHead className="hidden lg:table-cell">
              Email and phone
            </TableHead>
            <TableHead className="hidden sm:table-cell">Status</TableHead>
            <TableHead className="hidden xl:table-cell">
              Last contacted
            </TableHead>
            <TableHead className="hidden text-right sm:table-cell">
              Open deals
            </TableHead>
            <TableHead className="w-10">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {contacts.isLoading
            ? SKELETON_KEYS.map((key) => (
                <TableRow key={key}>
                  <TableCell colSpan={COLUMNS}>
                    <Skeleton className="h-8 w-full" />
                  </TableCell>
                </TableRow>
              ))
            : contacts.records.map((contact) => (
                <ContactRow
                  contact={contact}
                  key={contact.recordId}
                  onDelete={onDelete}
                  summary={{
                    lastContacted: lastContacted.data?.get(contact.PrimaryKey),
                    openDeals: openDeals.get(contact.PrimaryKey)?.count ?? 0,
                    openValue: openDeals.get(contact.PrimaryKey)?.value ?? 0,
                  }}
                />
              ))}
        </TableBody>
      </Table>
      {!contacts.isLoading && contacts.total === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No contacts match</EmptyTitle>
            <EmptyDescription>
              Try a different search, or clear the filters.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={onClear} variant="outline">
              Clear filters
            </Button>
          </EmptyContent>
        </Empty>
      ) : null}
    </Card>
  );
};

export const ContactsPage = () => {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const actions = useCrmActions();
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<ContactItem>();
  // Same query as the table, so this shares its cache rather than refetching.
  // The same live query as the table; it answers from memory.
  const contacts = useContactList(search);

  const update = useCallback(
    (changes: Partial<ContactSearch>) => {
      // Filters replace the history entry: Back should leave the page, not
      // step through every keystroke.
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

  const hasFilters = Boolean(search.q || search.status || search.company);
  const clearFilters = () => {
    setText("");
    update({ company: undefined, q: undefined, status: undefined });
  };
  const isEmptyFile =
    !contacts.isLoading && contacts.total === 0 && !hasFilters;

  return (
    <>
      <PageHeader
        actions={
          <Button onClick={() => actions.newContact()}>
            <UserPlusIcon data-icon="inline-start" />
            New contact
          </Button>
        }
        description="Everyone you work with, and where things stand with them."
        title="Contacts"
      />

      {isEmptyFile ? (
        <EmptyCrm />
      ) : (
        <>
          <ContactsToolbar
            hasFilters={hasFilters}
            onClear={clearFilters}
            onTextChange={setText}
            search={search}
            text={text}
            update={update}
          />
          <ContactsTable
            onClear={clearFilters}
            onDelete={confirmDelete}
            onSort={(sort) =>
              update({
                dir:
                  search.sort === sort && search.dir === "asc" ? "desc" : "asc",
                sort,
              })
            }
            search={search}
          />
          {contacts.total > 0 ? (
            <PaginationBar
              text={paginationContacts}
              onPageChange={(page) =>
                navigate({ search: (previous) => ({ ...previous, page }) })
              }
              page={search.page}
              pageSize={CONTACTS_PAGE_SIZE}
              total={contacts.total}
            />
          ) : null}
        </>
      )}

      <DeleteContactDialog contact={deleteTarget} {...deleteDialog} />
    </>
  );
};
