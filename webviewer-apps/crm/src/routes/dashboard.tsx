import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowRightIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  MessageSquarePlusIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { PageHeader } from "@/components/page-header";
import { QueryError } from "@/components/query-error";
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
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { dealsCollection } from "@/data/collections";
import { useCrmActions } from "@/features/actions/crm-actions";
import {
  ActivityItem,
  DeleteActivityDialog,
} from "@/features/activities/activity-item";
import type { ActivityItem as Activity } from "@/features/activities/api";
import { useActivitiesByKey } from "@/features/activities/api";
import { isDone } from "@/features/activities/rules";
import { ContactAvatar } from "@/features/contacts/contact-avatar";
import { ContactKeyLink } from "@/features/contacts/contact-key-link";
import { contactName } from "@/features/contacts/contact-name";
import {
  ATTENTION_LIMIT,
  CHART_WEEKS,
  dashboardQueries,
  useContactCount,
  useDealFigures,
  useQuietContacts,
  QUIET_DAYS,
} from "@/features/dashboard/api";
import type { StageTotal } from "@/features/dashboard/api";
import {
  ConversationChart,
  ConversationLegend,
  ConversationTable,
} from "@/features/dashboard/conversation-chart";
import { useOverdueDeals } from "@/features/deals/api";
import { stageLabel } from "@/features/deals/stages";
import { EmptyCrm } from "@/features/sample-data/empty-crm";
import { useDeleteTarget } from "@/hooks/use-delete-target";
import { useToday } from "@/hooks/use-today";
import { toIsoDate, isoToFileMakerDate, toNumber } from "@/lib/filemaker";
import {
  formatCurrency,
  formatCurrencyShort,
  formatNumber,
  formatPercent,
  formatRelativePhrase,
} from "@/lib/format";
import { sumBy } from "@/lib/sum";

const countText = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const StatTile = ({
  hint,
  label,
  loading,
  value,
}: {
  label: string;
  value: string;
  hint: ReactNode;
  loading: boolean;
}) => (
  <Card className="gap-1 py-5">
    <CardHeader className="px-5">
      <CardDescription>{label}</CardDescription>
    </CardHeader>
    <CardContent className="flex flex-col gap-1 px-5">
      {loading ? (
        <Skeleton className="h-9 w-28" />
      ) : (
        <p className="text-3xl font-semibold tracking-tight">{value}</p>
      )}
      <p className="text-muted-foreground text-xs">{hint || " "}</p>
    </CardContent>
  </Card>
);

const ListSkeleton = () => (
  <div className="flex flex-col gap-3">
    <Skeleton className="h-10" />
    <Skeleton className="h-10" />
    <Skeleton className="h-10" />
  </div>
);

const ConversationsCard = () => {
  const weeks = useQuery({
    ...dashboardQueries.page(),
    select: (page) => page.conversations,
  });
  const total = sumBy(
    weeks.data ?? [],
    (week) => week.counts.Call + week.counts.Email + week.counts.Meeting
  );
  return (
    <Card>
      <Tabs defaultValue="chart">
        <CardHeader>
          <CardTitle>Conversations</CardTitle>
          <CardDescription>
            {`Calls, emails and meetings per week · ${formatNumber(total)} in the last ${CHART_WEEKS} weeks`}
          </CardDescription>
          <CardAction>
            <TabsList>
              <TabsTrigger value="chart">Chart</TabsTrigger>
              <TabsTrigger value="table">Table</TabsTrigger>
            </TabsList>
          </CardAction>
        </CardHeader>
        <CardContent className="pt-4">
          {weeks.isError ? (
            <QueryError error={weeks.error} onRetry={() => weeks.refetch()} />
          ) : null}
          {weeks.isPending ? <Skeleton className="h-64" /> : null}
          {weeks.data ? (
            <>
              <TabsContent className="flex flex-col gap-3" value="chart">
                <ConversationLegend />
                <ConversationChart weeks={weeks.data} />
              </TabsContent>
              <TabsContent value="table">
                <ConversationTable weeks={weeks.data} />
              </TabsContent>
            </>
          ) : null}
        </CardContent>
      </Tabs>
    </Card>
  );
};

const AttentionHeading = ({
  children,
  count,
}: {
  children: string;
  count: number;
}) => (
  <h3 className="text-muted-foreground flex items-center justify-between text-xs font-medium tracking-wide uppercase">
    {children}
    <span className="tabular-nums">{formatNumber(count)}</span>
  </h3>
);

const QuietLogButton = ({
  contactKey,
  name,
}: {
  contactKey: string;
  name: string;
}) => {
  const actions = useCrmActions();
  return (
    <Button
      aria-label={`Log activity with ${name}`}
      onClick={() =>
        actions.logActivity({ contactKey, contactLabel: name, type: "Call" })
      }
      size="icon-sm"
      title="Log a call or email"
      variant="outline"
    >
      <MessageSquarePlusIcon />
    </Button>
  );
};

/**
 * The three lists of the attention card, and their loading and empty states.
 * Follow-ups due come from the dashboard's one call, with their rows from the
 * activities collection, so one ticked off leaves the list at once. Deals
 * past their date and quiet contacts are live over the deals.
 */
const useAttention = () => {
  const page = useQuery(dashboardQueries.page());
  const today = useToday();
  const dueRows = useActivitiesByKey(page.data?.dueKeys, "asc");
  const dueOpen = (dueRows.data ?? []).filter((row) => !isDone(row));
  const dueDone = (dueRows.data?.length ?? 0) - dueOpen.length;
  const due = page.data
    ? {
        foundCount: Math.max(page.data.dueCount - dueDone, 0),
        records: dueOpen.slice(0, ATTENTION_LIMIT),
      }
    : undefined;
  const overdueRows = useOverdueDeals(toIsoDate(today));
  const overdue = overdueRows.data
    ? {
        foundCount: overdueRows.data.length,
        records: overdueRows.data.slice(0, ATTENTION_LIMIT),
      }
    : undefined;
  const quiet = useQuietContacts(page.data?.lastActivity);
  return {
    due,
    error: page.error,
    loading: page.isPending || overdueRows.isLoading || !quiet,
    nothing:
      due?.foundCount === 0 && overdue?.foundCount === 0 && quiet?.total === 0,
    overdue,
    quiet,
    retry: () => {
      void page.refetch();
      void dealsCollection.utils.refetch();
    },
  };
};

type Attention = ReturnType<typeof useAttention>;

const DueSection = ({
  due,
  onDelete: confirmDelete,
}: {
  due: NonNullable<Attention["due"]>;
  onDelete: (activity: Activity) => void;
}) => (
  <section className="flex flex-col gap-1" aria-label="Follow-ups due">
    <AttentionHeading count={due.foundCount}>Follow-ups due</AttentionHeading>
    <ul className="flex flex-col divide-y">
      {due.records.map((activity) => (
        <ActivityItem
          activity={activity}
          key={activity.recordId}
          onDelete={confirmDelete}
          showContact
        />
      ))}
    </ul>
    {due.foundCount > ATTENTION_LIMIT ? (
      <Button asChild className="self-start" size="sm" variant="ghost">
        <Link search={{ due: "overdue" }} to="/activities">
          {`All ${formatNumber(due.foundCount)} due`}
          <ArrowRightIcon data-icon="inline-end" />
        </Link>
      </Button>
    ) : null}
  </section>
);

const OverdueDealsSection = ({
  overdue,
}: {
  overdue: NonNullable<Attention["overdue"]>;
}) => (
  <section
    className="flex flex-col gap-1"
    aria-label="Deals past their close date"
  >
    <AttentionHeading count={overdue.foundCount}>
      Past expected close
    </AttentionHeading>
    <ul className="flex flex-col divide-y">
      {overdue.records.map((deal) => (
        <li className="flex items-center gap-3 py-2.5" key={deal.recordId}>
          <CircleAlertIcon
            aria-hidden
            className="text-muted-foreground size-4 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{deal.Name}</p>
            <p className="text-muted-foreground truncate text-xs">
              <ContactKeyLink
                className="font-normal"
                contactKey={deal.ID_Contact}
              >
                {contactName({
                  Company: deal["Contacts::Company"],
                  "First Name": deal["Contacts::First Name"],
                  "Last Name": deal["Contacts::Last Name"],
                })}
              </ContactKeyLink>
              {` · ${stageLabel(deal.Stage)} · was due ${formatRelativePhrase(deal.Date_ExpectedClose)}`}
            </p>
          </div>
          <span className="text-sm tabular-nums">
            {formatCurrencyShort(toNumber(deal.Amount))}
          </span>
        </li>
      ))}
    </ul>
  </section>
);

const QuietSection = ({
  quiet,
}: {
  quiet: NonNullable<Attention["quiet"]>;
}) => (
  <section className="flex flex-col gap-1" aria-label="Gone quiet">
    <AttentionHeading count={quiet.total}>
      {`Quiet for ${QUIET_DAYS}+ days`}
    </AttentionHeading>
    <ul className="flex flex-col divide-y">
      {quiet.contacts.map(({ contact, lastActivity }) => {
        const name = contactName(contact);
        return (
          <li
            className="flex items-center gap-3 py-2.5"
            key={contact.PrimaryKey}
          >
            <ContactAvatar contact={contact} size="sm" />
            <div className="min-w-0 flex-1">
              <ContactKeyLink
                className="block text-sm"
                contactKey={contact.PrimaryKey}
              >
                {name}
              </ContactKeyLink>
              <span className="text-muted-foreground block truncate text-xs">
                Open deal ·{" "}
                {lastActivity
                  ? `last contact ${formatRelativePhrase(isoToFileMakerDate(lastActivity))}`
                  : "never contacted"}
              </span>
            </div>
            <QuietLogButton contactKey={contact.PrimaryKey} name={name} />
          </li>
        );
      })}
    </ul>
  </section>
);

const AttentionCard = () => {
  const { due, error, loading, nothing, overdue, quiet, retry } =
    useAttention();
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<Activity>();

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle>Needs attention</CardTitle>
        <CardDescription>
          Follow-ups due, deals slipping, people gone quiet
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {error ? <QueryError error={error} onRetry={retry} /> : null}
        {loading ? <ListSkeleton /> : null}
        {nothing ? (
          <Empty className="p-6">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CircleCheckIcon />
              </EmptyMedia>
              <EmptyTitle>All caught up</EmptyTitle>
              <EmptyDescription>
                Nothing overdue, and every open deal has recent contact.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : null}
        {due && due.foundCount > 0 ? (
          <DueSection due={due} onDelete={confirmDelete} />
        ) : null}
        {overdue && overdue.foundCount > 0 ? (
          <OverdueDealsSection overdue={overdue} />
        ) : null}
        {quiet && quiet.total > 0 ? <QuietSection quiet={quiet} /> : null}
      </CardContent>
      <DeleteActivityDialog activity={deleteTarget} {...deleteDialog} />
    </Card>
  );
};

/** One hue, in pipeline order; every bar is labeled, so no legend is needed. */
const StageBars = ({ stages }: { stages: StageTotal[] }) => {
  const max = Math.max(...stages.map((stage) => stage.value), 0);
  return (
    <ul aria-label="Open pipeline by stage" className="flex flex-col gap-3">
      {stages.map((stage) => (
        <li className="flex flex-col gap-1.5" key={stage.stage}>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-medium">{stageLabel(stage.stage)}</span>
            <span className="tabular-nums">
              {formatCurrency(stage.value)}
              <span className="text-muted-foreground">
                {" · "}
                {countText(stage.deals, "deal", "deals")}
              </span>
            </span>
          </div>
          <div className="bg-muted h-2 overflow-hidden rounded-full">
            <div
              className="bg-primary h-full rounded-full"
              style={{
                width: `${max > 0 ? Math.max((stage.value / max) * 100, stage.value > 0 ? 1 : 0) : 0}%`,
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
};

const PipelineCard = () => {
  const live = useDealFigures();
  const stages = {
    data: live.figures?.stages,
    error: dealsCollection.utils.lastError,
    isError: dealsCollection.utils.isError,
    isPending: live.isLoading,
    refetch: () => dealsCollection.utils.refetch(),
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Pipeline by stage</CardTitle>
        <CardDescription>Open deal value at each stage</CardDescription>
        <CardAction>
          <Button asChild size="sm" variant="ghost">
            <Link to="/pipeline">
              Board
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {stages.isError ? (
          <QueryError error={stages.error} onRetry={() => stages.refetch()} />
        ) : null}
        {stages.isPending ? <ListSkeleton /> : null}
        {stages.data ? <StageBars stages={stages.data} /> : null}
      </CardContent>
    </Card>
  );
};

const RecentActivityCard = () => {
  const page = useQuery(dashboardQueries.page());
  const rows = useActivitiesByKey(page.data?.recentKeys, "desc");
  const recent = {
    data: page.data ? (rows.data ?? []) : undefined,
    error: page.error,
    isError: page.isError,
    isPending: page.isPending,
    refetch: page.refetch,
  };
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<Activity>();
  return (
    <Card className="gap-2">
      <CardHeader>
        <CardTitle>Recent activity</CardTitle>
        <CardDescription>
          The latest calls, emails, meetings and notes
        </CardDescription>
        <CardAction>
          <Button asChild size="sm" variant="ghost">
            <Link search={{ view: "done" }} to="/activities">
              View all
              <ArrowRightIcon data-icon="inline-end" />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {recent.isError ? (
          <QueryError error={recent.error} onRetry={() => recent.refetch()} />
        ) : null}
        {recent.isPending ? <ListSkeleton /> : null}
        {recent.data?.length === 0 ? (
          <p className="text-muted-foreground py-2 text-sm">
            Nothing logged yet.
          </p>
        ) : null}
        <ul className="flex flex-col divide-y">
          {recent.data?.map((activity) => (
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

/** The four headline figures: deal figures and contacts live, tasks FileMaker's SQL. */
const useSummary = () => {
  const page = useQuery(dashboardQueries.page());
  const deals = useDealFigures();
  const contacts = useContactCount();
  const data =
    deals.figures && contacts.count !== undefined
      ? {
          ...deals.figures,
          contacts: contacts.count,
          openTasks: page.data?.tasks.open ?? 0,
          overdueTasks: page.data?.tasks.overdue ?? 0,
        }
      : undefined;
  return {
    data,
    error: page.error ?? dealsCollection.utils.lastError,
    isError: page.isError || dealsCollection.utils.isError,
    refetch: page.refetch,
  };
};

type Summary = NonNullable<ReturnType<typeof useSummary>["data"]>;

const winRateText = (data: Summary) =>
  data.winRate === undefined
    ? ""
    : ` · ${formatPercent(data.winRate)} win rate, 90 days`;

const SummaryTiles = ({ data }: { data: Summary | undefined }) => (
  <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
    <StatTile
      hint={
        data
          ? `${countText(data.openDeals, "open deal", "open deals")} · ${formatCurrencyShort(data.weightedValue)} weighted`
          : ""
      }
      label="Open pipeline"
      loading={!data}
      value={formatCurrencyShort(data?.openValue ?? 0)}
    />
    <StatTile
      hint={
        data
          ? `${countText(data.wonThisMonthCount, "deal", "deals")}${winRateText(data)}`
          : ""
      }
      label="Won this month"
      loading={!data}
      value={formatCurrencyShort(data?.wonThisMonth ?? 0)}
    />
    <StatTile
      hint={
        data
          ? `${countText(data.openTasks, "follow-up", "follow-ups")} planned`
          : ""
      }
      label="Overdue follow-ups"
      loading={!data}
      value={formatNumber(data?.overdueTasks ?? 0)}
    />
    <StatTile
      hint={
        <Link className="hover:underline" to="/companies">
          See companies
        </Link>
      }
      label="Contacts"
      loading={!data}
      value={formatNumber(data?.contacts ?? 0)}
    />
  </div>
);

export const DashboardPage = () => {
  const actions = useCrmActions();
  const summary = useSummary();
  const { data } = summary;

  if (data?.contacts === 0) {
    return (
      <>
        <PageHeader title="Dashboard" />
        <EmptyCrm />
      </>
    );
  }

  return (
    <>
      <PageHeader
        actions={
          <Button onClick={() => actions.logActivity()}>
            <MessageSquarePlusIcon data-icon="inline-start" />
            Log activity
          </Button>
        }
        description={
          data
            ? `Your pipeline and follow-ups across ${countText(data.contacts, "contact", "contacts")}.`
            : "Your pipeline and follow-ups."
        }
        title="Dashboard"
      />

      {summary.isError ? (
        <QueryError error={summary.error} onRetry={() => summary.refetch()} />
      ) : null}

      <SummaryTiles data={data} />

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <ConversationsCard />
          <RecentActivityCard />
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <AttentionCard />
          <PipelineCard />
        </div>
      </div>
    </>
  );
};
