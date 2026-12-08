import { eq, lower, useLiveQuery } from "@tanstack/react-db";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import {
  Building2Icon,
  HandCoinsIcon,
  PencilIcon,
  UserPlusIcon,
} from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";

import { TextField } from "@/components/form-fields";
import { QueryError } from "@/components/query-error";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  activitiesCollection,
  contactsCollection,
  dealsCollection,
} from "@/data/collections";
import { companyActivities } from "@/data/live-queries";
import { liveState } from "@/data/live-state";
import { renameCompany, track } from "@/data/mutations";
import { useCrmActions } from "@/features/actions/crm-actions";
import {
  ActivityItem,
  DeleteActivityDialog,
} from "@/features/activities/activity-item";
import type { ActivityItem as Activity } from "@/features/activities/api";
import { useCompanies } from "@/features/companies/api";
import { ContactAvatar } from "@/features/contacts/contact-avatar";
import { contactName } from "@/features/contacts/contact-name";
import { ContactStatusBadge } from "@/features/contacts/contact-status-badge";
import { useCompanyDeals } from "@/features/deals/api";
import type { DealItem } from "@/features/deals/api";
import { DealActionsMenu } from "@/features/deals/deal-actions-menu";
import { DealHealthBadge, DealStageBadge } from "@/features/deals/deal-badges";
import { DeleteDealDialog } from "@/features/deals/delete-deal-dialog";
import { isOpenStage } from "@/features/deals/stages";
import { useDeleteTarget } from "@/hooks/use-delete-target";
import { isoToFileMakerDate, toNumber } from "@/lib/filemaker";
import {
  formatCurrency,
  formatCurrencyShort,
  formatDate,
  formatNumber,
  formatRelativeDate,
} from "@/lib/format";

const countText = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const route = getRouteApi("/companies/$company");

/** Recent activities a company page shows. */
const COMPANY_RECENT = 12;

const StatTile = ({
  hint,
  label,
  value,
}: {
  label: string;
  value: string;
  hint: string;
}) => (
  <Card className="gap-1 py-5">
    <CardHeader className="px-5">
      <CardDescription>{label}</CardDescription>
    </CardHeader>
    <CardContent className="flex flex-col gap-1 px-5">
      <p className="text-2xl font-semibold tracking-tight">{value}</p>
      <p className="text-muted-foreground text-xs">{hint || " "}</p>
    </CardContent>
  </Card>
);

const RenameDialog = ({
  company,
  onOpenChange,
  open,
}: {
  company: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const navigate = useNavigate();
  const [name, setName] = useState(company);
  const [error, setError] = useState<string>();
  /**
   * Every contact moves to the new name at once, and the page follows it; if
   * FileMaker refuses, they all move back, and so does the page.
   */
  const rename = {
    isPending: false,
    mutate: async () => {
      const to = name.trim();
      const { count, transaction } = renameCompany(company, to);
      onOpenChange(false);
      void navigate({
        params: { company: to },
        replace: true,
        to: "/companies/$company",
      });
      const saved = await track(transaction, {
        description: `Updated ${countText(count, "contact", "contacts")}.`,
        failure: "Couldn’t rename the company",
        success: `Renamed to ${to}`,
      });
      if (!saved) {
        // FileMaker refused, so the old name is still the company's.
        void navigate({
          params: { company },
          replace: true,
          to: "/companies/$company",
        });
      }
    },
  };
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim()) {
      setError("Enter the company’s name.");
      return;
    }
    if (name.trim() === company) {
      onOpenChange(false);
      return;
    }
    void rename.mutate();
  };
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogContent>
        <form noValidate onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{`Rename ${company}`}</DialogTitle>
            <DialogDescription>
              {`Every contact at ${company} moves to the new name. Use an existing name to merge two companies.`}
            </DialogDescription>
          </DialogHeader>
          <div className="py-6">
            <TextField
              autoFocus
              error={error}
              label="Company name"
              onChange={(next) => {
                setName(next);
                setError(undefined);
              }}
              value={name}
            />
          </div>
          <DialogFooter>
            <Button
              onClick={() => onOpenChange(false)}
              type="button"
              variant="outline"
            >
              Cancel
            </Button>
            <Button disabled={rename.isPending} type="submit">
              {rename.isPending ? <Spinner data-icon="inline-start" /> : null}
              Rename
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const PeopleCard = ({ company }: { company: string }) => {
  const actions = useCrmActions();
  const people = liveState(
    useLiveQuery({
      query: (q) =>
        q
          .from({ contact: contactsCollection })
          .where(({ contact }) => eq(contact.Company, company))
          .orderBy(({ contact }) => lower(contact["Last Name"]), "asc")
          .orderBy(({ contact }) => lower(contact["First Name"]), "asc"),
    }),
    contactsCollection
  );
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>People</CardTitle>
        <CardDescription>
          {people.data
            ? countText(people.data.length, "contact", "contacts")
            : " "}
        </CardDescription>
        <CardAction>
          <Button
            onClick={() => actions.newContact({ company })}
            size="sm"
            variant="outline"
          >
            <UserPlusIcon data-icon="inline-start" />
            Add person
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {people.isError ? (
          <QueryError error={people.error} onRetry={() => people.refetch()} />
        ) : null}
        {people.isPending ? <Skeleton className="h-32" /> : null}
        <ul className="flex flex-col divide-y">
          {people.data?.map((person) => (
            <li
              className="flex items-center gap-3 py-2.5"
              key={person.recordId}
            >
              <ContactAvatar contact={person} />
              <div className="min-w-0 flex-1">
                {person.recordId ? (
                  <Link
                    className="block truncate text-sm font-medium hover:underline"
                    params={{ recordId: person.recordId }}
                    to="/contacts/$recordId"
                  >
                    {contactName(person)}
                  </Link>
                ) : (
                  <span className="block truncate text-sm font-medium">
                    {contactName(person)}
                  </span>
                )}
                <span className="text-muted-foreground block truncate text-xs">
                  {person["Job Title"] || person["Email Addresses::Address"]}
                </span>
              </div>
              <ContactStatusBadge status={person.Status} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
};

const CompanyDeals = ({ company }: { company: string }) => {
  const deals = liveState(useCompanyDeals(company), dealsCollection);
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<DealItem>();
  const records = deals.data ?? [];
  const open = records.filter((deal) => isOpenStage(deal.Stage));
  const closed = records.filter((deal) => !isOpenStage(deal.Stage));
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>Deals</CardTitle>
        <CardDescription>
          {deals.data
            ? `${countText(open.length, "open deal", "open deals")} · ${countText(closed.length, "closed deal", "closed deals")}`
            : " "}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {deals.isError ? (
          <QueryError error={deals.error} onRetry={() => deals.refetch()} />
        ) : null}
        {deals.isPending ? <Skeleton className="h-24" /> : null}
        {deals.data?.length === 0 ? (
          <p className="text-muted-foreground text-sm">No deals yet.</p>
        ) : null}
        <ul className="flex flex-col divide-y">
          {[...open, ...closed].map((deal) => (
            <li className="flex items-center gap-3 py-2.5" key={deal.recordId}>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <span className="truncate text-sm font-medium">
                  {deal.Name}
                </span>
                <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                  <DealStageBadge stage={deal.Stage} />
                  <DealHealthBadge deal={deal} />
                  <span>
                    {contactName({
                      "First Name": deal["Contacts::First Name"],
                      "Last Name": deal["Contacts::Last Name"],
                    })}
                    {" · "}
                    {isOpenStage(deal.Stage)
                      ? `expected ${formatDate(deal.Date_ExpectedClose)}`
                      : `closed ${formatDate(deal.Date_Closed)}`}
                  </span>
                </div>
              </div>
              <span className="text-sm font-medium tabular-nums">
                {formatCurrency(toNumber(deal.Amount))}
              </span>
              <DealActionsMenu deal={deal} onDelete={confirmDelete} />
            </li>
          ))}
        </ul>
      </CardContent>
      <DeleteDealDialog deal={deleteTarget} {...deleteDialog} />
    </Card>
  );
};

const CompanyActivity = ({ company }: { company: string }) => {
  const live = liveState(
    useLiveQuery(companyActivities(company)),
    activitiesCollection
  );
  const activities = {
    ...live,
    data: live.data?.slice(0, COMPANY_RECENT),
  };
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<Activity>();
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle>Recent activity</CardTitle>
        <CardDescription>{`With anyone at ${company}`}</CardDescription>
      </CardHeader>
      <CardContent>
        {activities.isError ? (
          <QueryError
            error={activities.error}
            onRetry={() => activities.refetch()}
          />
        ) : null}
        {activities.isPending ? <Skeleton className="h-24" /> : null}
        {activities.data?.length === 0 ? (
          <p className="text-muted-foreground py-2 text-sm">
            Nothing logged yet.
          </p>
        ) : null}
        <ul className="flex flex-col divide-y">
          {activities.data?.map((activity) => (
            <ActivityItem
              activity={activity}
              key={activity.recordId}
              onDelete={confirmDelete}
              showContact
            />
          ))}
        </ul>
      </CardContent>
      <DeleteActivityDialog activity={deleteTarget} {...deleteDialog} />
    </Card>
  );
};

export const CompanyDetailPage = () => {
  const { company } = route.useParams();
  const actions = useCrmActions();
  // One call to FileMaker for the whole page; each card selects its part.
  const page = useCompanies();
  const [renaming, setRenaming] = useState(false);
  const summary = page.data?.find((entry) => entry.name === company);

  if (page.data && !summary) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Building2Icon />
          </EmptyMedia>
          <EmptyTitle>{`No one works at ${company}`}</EmptyTitle>
          <EmptyDescription>
            A company exists while at least one contact has its name.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline">
            <Link to="/companies">Back to companies</Link>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/companies">Companies</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{company}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span
            aria-hidden
            className="bg-muted text-muted-foreground flex size-14 shrink-0 items-center justify-center rounded-xl"
          >
            <Building2Icon className="size-6" />
          </span>
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {company}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => actions.newContact({ company })}>
            <UserPlusIcon data-icon="inline-start" />
            Add person
          </Button>
          <Button onClick={() => actions.newDeal()} variant="outline">
            <HandCoinsIcon data-icon="inline-start" />
            New deal
          </Button>
          <Button onClick={() => setRenaming(true)} variant="outline">
            <PencilIcon data-icon="inline-start" />
            Rename
          </Button>
        </div>
      </div>

      {summary ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatTile
            hint="Contacts with this company"
            label="People"
            value={formatNumber(summary.contacts)}
          />
          <StatTile
            hint={countText(summary.openDeals, "open deal", "open deals")}
            label="Open pipeline"
            value={formatCurrencyShort(summary.openValue)}
          />
          <StatTile
            hint="All time"
            label="Won"
            value={formatCurrencyShort(summary.wonValue)}
          />
          <StatTile
            hint="Latest call, email, meeting or note"
            label="Last activity"
            value={
              summary.lastActivity
                ? formatRelativeDate(isoToFileMakerDate(summary.lastActivity))
                : "Never"
            }
          />
        </div>
      ) : (
        <Skeleton className="h-28" />
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          <PeopleCard company={company} />
          <CompanyDeals company={company} />
        </div>
        <CompanyActivity company={company} />
      </div>

      {renaming ? (
        <RenameDialog company={company} onOpenChange={setRenaming} open />
      ) : null}
    </>
  );
};
