import { useLiveQuery } from "@tanstack/react-db";
import { getRouteApi, Link, useNavigate } from "@tanstack/react-router";
import {
  CalendarPlusIcon,
  EllipsisIcon,
  ExternalLinkIcon,
  HandCoinsIcon,
  MessageSquarePlusIcon,
  PencilIcon,
  Trash2Icon,
  UserXIcon,
} from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  activitiesCollection,
  contactsCollection,
  dealsCollection,
  phonesCollection,
} from "@/data/collections";
import { contactActivities } from "@/data/live-queries";
import { liveState } from "@/data/live-state";
import { useCrmActions } from "@/features/actions/crm-actions";
import {
  ActivityItem,
  DeleteActivityDialog,
} from "@/features/activities/activity-item";
import type { ActivityItem as Activity } from "@/features/activities/api";
import { isDone } from "@/features/activities/rules";
import { useContactMethods } from "@/features/contact-methods/api";
import { ContactMethodsEditor } from "@/features/contact-methods/contact-methods-editor";
import { websiteHref, websiteLabel } from "@/features/contact-methods/rules";
import { useContact } from "@/features/contacts/api";
import { ContactAvatar } from "@/features/contacts/contact-avatar";
import {
  contactDisplayName,
  contactName,
} from "@/features/contacts/contact-name";
import { ContactStatusBadge } from "@/features/contacts/contact-status-badge";
import { DeleteContactDialog } from "@/features/contacts/delete-contact-dialog";
import type { ContactItem } from "@/features/contacts/types";
import { useContactDeals } from "@/features/deals/api";
import type { DealItem } from "@/features/deals/api";
import { DealActionsMenu } from "@/features/deals/deal-actions-menu";
import { DealHealthBadge, DealStageBadge } from "@/features/deals/deal-badges";
import { DeleteDealDialog } from "@/features/deals/delete-deal-dialog";
import { isOpenStage } from "@/features/deals/stages";
import { useDeleteTarget } from "@/hooks/use-delete-target";
import { toNumber } from "@/lib/filemaker";
import { formatCurrency, formatDate, formatRelativeDate } from "@/lib/format";
import { sumBy } from "@/lib/sum";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const route = getRouteApi("/contacts/$recordId");

/** History rows before "Show all", enough to see the recent story at a glance. */
const COLLAPSED_HISTORY = 12;

const monthHeading = new Intl.DateTimeFormat("en-US", {
  month: "long",
  year: "numeric",
});

const ListSkeleton = () => (
  <div className="flex flex-col gap-3">
    <Skeleton className="h-10" />
    <Skeleton className="h-10" />
    <Skeleton className="h-10" />
  </div>
);

const Detail = ({
  children,
  label,
}: {
  label: string;
  children: ReactNode;
}) => (
  <>
    <dt className="text-muted-foreground">{label}</dt>
    <dd className="min-w-0 truncate">{children || "—"}</dd>
  </>
);

const ContactInfoCard = ({ contact }: { contact: ContactItem }) => {
  const fields = contact;
  const live = useContactMethods(contact.PrimaryKey);
  const methods = {
    data: live.methods,
    error: phonesCollection.utils.lastError,
    isError: false,
    isPending: live.isLoading,
    refetch: () => phonesCollection.utils.refetch(),
  };
  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>Contact details</CardTitle>
        <CardDescription>Phones, emails and addresses</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {methods.isError ? (
          <QueryError error={methods.error} onRetry={() => methods.refetch()} />
        ) : null}
        {methods.isPending ? <ListSkeleton /> : null}
        {methods.data ? (
          <ContactMethodsEditor
            contactKey={fields.PrimaryKey}
            methods={methods.data}
          />
        ) : null}
        <Separator />
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <Detail label="Website">
            {fields.Website ? (
              <a
                className="inline-flex items-center gap-1 hover:underline"
                href={websiteHref(fields.Website)}
                rel="noopener noreferrer"
                target="_blank"
              >
                {websiteLabel(fields.Website)}
                <ExternalLinkIcon aria-hidden className="size-3" />
              </a>
            ) : null}
          </Detail>
          <Detail label="Added">{formatDate(fields.CreationTimestamp)}</Detail>
          <Detail label="Updated">
            {formatRelativeDate(fields.ModificationTimestamp)}
            {fields.ModifiedBy ? ` by ${fields.ModifiedBy}` : ""}
          </Detail>
        </dl>
      </CardContent>
    </Card>
  );
};

const DealsCard = ({ contact }: { contact: ContactItem }) => {
  const actions = useCrmActions();
  const deals = liveState(useContactDeals(contact.PrimaryKey), dealsCollection);
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<DealItem>();
  const records = deals.data ?? [];
  const open = records.filter((deal) => isOpenStage(deal.Stage));
  const openValue = sumBy(open, (deal) => toNumber(deal.Amount));
  const won = sumBy(
    records.filter((deal) => deal.Stage === "Won"),
    (deal) => toNumber(deal.Amount)
  );

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>Deals</CardTitle>
        <CardDescription>
          {records.length > 0
            ? `${formatCurrency(openValue)} open · ${formatCurrency(won)} won`
            : "Opportunities with this contact"}
        </CardDescription>
        <CardAction>
          <Button
            onClick={() =>
              actions.newDeal({
                contactKey: contact.PrimaryKey,
                contactLabel: contactName(contact),
              })
            }
            size="sm"
            variant="outline"
          >
            <HandCoinsIcon data-icon="inline-start" />
            New deal
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {deals.isError ? (
          <QueryError error={deals.error} onRetry={() => deals.refetch()} />
        ) : null}
        {deals.isPending ? <ListSkeleton /> : null}
        {deals.data?.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            No deals yet. Start one when there’s something to sell.
          </p>
        ) : null}
        <ul className="flex flex-col divide-y">
          {records.map((deal) => (
            <li className="flex items-center gap-3 py-2.5" key={deal.recordId}>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <button
                  className="truncate text-left text-sm font-medium hover:underline"
                  onClick={() => actions.editDeal(deal)}
                  type="button"
                >
                  {deal.Name}
                </button>
                <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                  <DealStageBadge stage={deal.Stage} />
                  <DealHealthBadge deal={deal} />
                  <span>
                    {isOpenStage(deal.Stage)
                      ? `Expected ${formatDate(deal.Date_ExpectedClose)}`
                      : `Closed ${formatDate(deal.Date_Closed)}`}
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

/** Completed activities grouped under month headings, newest first. */
const groupByMonth = (records: Activity[]) => {
  const groups: { heading: string; records: Activity[] }[] = [];
  for (const record of records) {
    const date = record.Date_Activity;
    const [month, , year] = date.split("/");
    const heading =
      month && year
        ? monthHeading.format(new Date(Number(year), Number(month) - 1, 1))
        : "Undated";
    const last = groups.at(-1);
    if (last?.heading === heading) {
      last.records.push(record);
    } else {
      groups.push({ heading, records: [record] });
    }
  }
  return groups;
};

/** Up next, then the deals, then the history: the long list goes last. */
const ActivityCards = ({
  contact,
  deals,
}: {
  contact: ContactItem;
  deals: ReactNode;
}) => {
  const actions = useCrmActions();
  // The subset the route loader started; on a return visit it is already here.
  const activities = liveState(
    useLiveQuery(contactActivities(contact.PrimaryKey)),
    activitiesCollection
  );
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<Activity>();
  const [showAll, setShowAll] = useState(false);
  const records = activities.data ?? [];
  // Planned items soonest first; undated ones last.
  const planned = records
    .filter((record) => !isDone(record))
    .toReversed()
    .toSorted((left, right) => {
      const a = left.Date_Activity ? 0 : 1;
      const b = right.Date_Activity ? 0 : 1;
      return a - b;
    });
  const history = records.filter((record) => isDone(record));
  const shown = showAll ? history : history.slice(0, COLLAPSED_HISTORY);
  const forContact = {
    contactKey: contact.PrimaryKey,
    contactLabel: contactName(contact),
  };

  return (
    <>
      <Card className="gap-2">
        <CardHeader>
          <CardTitle>Up next</CardTitle>
          <CardDescription>
            {activities.data && planned.length === 0 ? "Nothing planned" : null}
            {planned.length > 0
              ? count(planned.length, "planned follow-up", "planned follow-ups")
              : null}
          </CardDescription>
          <CardAction>
            <Button
              onClick={() =>
                actions.logActivity({
                  ...forContact,
                  done: false,
                  type: "Task",
                })
              }
              size="sm"
              variant="outline"
            >
              <CalendarPlusIcon data-icon="inline-start" />
              Plan follow-up
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {activities.isPending ? <ListSkeleton /> : null}
          {activities.data && planned.length === 0 ? (
            <p className="text-muted-foreground py-2 text-sm">
              Plan the next step so it doesn’t slip.
            </p>
          ) : null}
          <ul className="flex flex-col divide-y">
            {planned.map((activity) => (
              <ActivityItem
                activity={activity}
                key={activity.recordId}
                onDelete={confirmDelete}
              />
            ))}
          </ul>
        </CardContent>
      </Card>

      {deals}

      <Card className="gap-2">
        <CardHeader>
          <CardTitle>History</CardTitle>
          <CardDescription>
            {history.length > 0
              ? `${count(history.length, "activity", "activities")}, newest first`
              : "Calls, emails, meetings and notes"}
          </CardDescription>
          <CardAction>
            <Button onClick={() => actions.logActivity(forContact)} size="sm">
              <MessageSquarePlusIcon data-icon="inline-start" />
              Log activity
            </Button>
          </CardAction>
        </CardHeader>
        <CardContent>
          {activities.isError ? (
            <QueryError
              error={activities.error}
              onRetry={() => activities.refetch()}
            />
          ) : null}
          {activities.isPending ? <ListSkeleton /> : null}
          {activities.data && history.length === 0 ? (
            <Empty className="p-6">
              <EmptyHeader>
                <EmptyTitle>No history yet</EmptyTitle>
                <EmptyDescription>
                  Log calls, emails and meetings to build a picture of the
                  relationship.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
          {groupByMonth(shown).map((group) => (
            <section aria-label={group.heading} key={group.heading}>
              <h3 className="text-muted-foreground pt-3 text-xs font-medium tracking-wide uppercase">
                {group.heading}
              </h3>
              <ul className="flex flex-col divide-y">
                {group.records.map((activity) => (
                  <ActivityItem
                    activity={activity}
                    key={activity.recordId}
                    onDelete={confirmDelete}
                  />
                ))}
              </ul>
            </section>
          ))}
          {history.length > COLLAPSED_HISTORY ? (
            <Button
              className="mt-2 w-full"
              onClick={() => setShowAll((current) => !current)}
              variant="ghost"
            >
              {showAll
                ? "Show fewer"
                : `Show all ${count(history.length, "activity", "activities")}`}
            </Button>
          ) : null}
        </CardContent>
      </Card>
      <DeleteActivityDialog activity={deleteTarget} {...deleteDialog} />
    </>
  );
};

const ContactHeader = ({
  contact,
  onDelete,
}: {
  contact: ContactItem;
  onDelete: () => void;
}) => {
  const actions = useCrmActions();
  const fields = contact;
  const name = contactName(fields);
  const heading = contactDisplayName(fields);
  const forContact = { contactKey: fields.PrimaryKey, contactLabel: name };
  const role = fields["Job Title"];
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="flex min-w-0 items-center gap-4">
        <ContactAvatar className="size-14" contact={fields} size="lg" />
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="truncate text-2xl font-semibold tracking-tight">
            {heading.before && fields["First Name"] ? (
              <span className="text-muted-foreground font-normal">
                {heading.before}{" "}
              </span>
            ) : null}
            {heading.name}
            {heading.after ? (
              <span className="text-muted-foreground font-normal">
                {heading.after}
              </span>
            ) : null}
          </h1>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-sm">
            {role ? <span>{role}</span> : null}
            {role && fields.Company ? <span>at</span> : null}
            {fields.Company ? (
              <Link
                className="text-foreground font-medium hover:underline"
                params={{ company: fields.Company }}
                to="/companies/$company"
              >
                {fields.Company}
              </Link>
            ) : null}
            <ContactStatusBadge className="ml-1" status={fields.Status} />
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Button onClick={() => actions.logActivity(forContact)}>
          <MessageSquarePlusIcon data-icon="inline-start" />
          Log activity
        </Button>
        <Button onClick={() => actions.newDeal(forContact)} variant="outline">
          <HandCoinsIcon data-icon="inline-start" />
          New deal
        </Button>
        <Button onClick={() => actions.editContact(contact)} variant="outline">
          <PencilIcon data-icon="inline-start" />
          Edit
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button aria-label="More actions" size="icon" variant="outline">
              <EllipsisIcon />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuItem
                onSelect={() =>
                  actions.logActivity({
                    ...forContact,
                    done: false,
                    type: "Task",
                  })
                }
              >
                <CalendarPlusIcon />
                Plan follow-up
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onDelete} variant="destructive">
                <Trash2Icon />
                Delete contact
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
};

const ContactMissing = () => (
  <Empty className="border">
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <UserXIcon />
      </EmptyMedia>
      <EmptyTitle>Contact not found</EmptyTitle>
      <EmptyDescription>
        It may have been deleted, here or in FileMaker.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button asChild variant="outline">
        <Link to="/contacts">Back to contacts</Link>
      </Button>
    </EmptyContent>
  </Empty>
);

export const ContactDetailPage = () => {
  const { recordId } = route.useParams();
  const navigate = useNavigate();
  // One call to FileMaker for the whole page; each card selects its part.
  const contact = liveState(useContact(recordId), contactsCollection);
  const [deleteOpen, setDeleteOpen] = useState(false);

  if (contact.isError) {
    return (
      <QueryError error={contact.error} onRetry={() => contact.refetch()} />
    );
  }
  if (contact.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <Skeleton className="h-16 w-80" />
        <div className="grid gap-6 lg:grid-cols-3">
          <Skeleton className="h-96" />
          <Skeleton className="h-96 lg:col-span-2" />
        </div>
      </div>
    );
  }
  if (!contact.data) {
    return <ContactMissing />;
  }
  const record = contact.data;

  return (
    <>
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link to="/contacts">Contacts</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage>{contactName(record)}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <ContactHeader contact={record} onDelete={() => setDeleteOpen(true)} />

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6">
          <ContactInfoCard contact={record} />
        </div>
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <ActivityCards
            contact={record}
            deals={<DealsCard contact={record} />}
          />
        </div>
      </div>

      <DeleteContactDialog
        contact={record}
        onDeleted={() => navigate({ to: "/contacts" })}
        onOpenChange={setDeleteOpen}
        open={deleteOpen}
      />
    </>
  );
};
