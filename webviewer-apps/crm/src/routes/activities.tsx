import { getRouteApi } from "@tanstack/react-router";
import {
  CalendarCheckIcon,
  CalendarPlusIcon,
  MessageSquarePlusIcon,
} from "lucide-react";
import { useCallback } from "react";

import { FilterSelect } from "@/components/filter-select";
import { PageHeader } from "@/components/page-header";
import { PaginationBar } from "@/components/pagination-bar";
import { QueryError } from "@/components/query-error";
import { SearchInput } from "@/components/search-input";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { activitiesCollection } from "@/data/collections";
import { useCrmActions } from "@/features/actions/crm-actions";
import {
  ActivityItem,
  DeleteActivityDialog,
} from "@/features/activities/activity-item";
import {
  ACTIVITIES_PAGE_SIZE,
  HISTORY_MONTHS,
  useActivityList,
} from "@/features/activities/api";
import type {
  ActivityItem as Activity,
  DueFilter,
} from "@/features/activities/api";
import { activityTypeLabel } from "@/features/activities/rules";
import type { ActivitySearch } from "@/features/activities/search";
import { useValueList } from "@/features/value-lists/api";
import { useDeleteTarget } from "@/hooks/use-delete-target";
import { useSearchText } from "@/hooks/use-search-text";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const paginationActivities = {
  none: "No activities",
  range: (first: string, last: string, total: string) =>
    `${first}–${last} of ${total} activities`,
};

const route = getRouteApi("/activities");

const DUE_FILTERS: { value: DueFilter; label: string }[] = [
  { label: "Overdue", value: "overdue" },
  { label: "Today", value: "today" },
  { label: "Next 7 days", value: "week" },
];

interface ToolbarProps {
  search: ActivitySearch;
  text: string;
  onTextChange: (text: string) => void;
  update: (changes: Partial<ActivitySearch>) => void;
  hasFilters: boolean;
  onClear: () => void;
}

const ActivitiesToolbar = ({
  hasFilters,
  onClear,
  onTextChange,
  search,
  text,
  update,
}: ToolbarProps) => {
  const types = useValueList("ActivityType");
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <Tabs
        onValueChange={(view) =>
          update({ due: undefined, view: view === "done" ? "done" : "open" })
        }
        value={search.view}
      >
        <TabsList>
          <TabsTrigger value="open">Planned</TabsTrigger>
          <TabsTrigger value="done">History</TabsTrigger>
        </TabsList>
      </Tabs>
      <SearchInput
        label="Search activities"
        onChange={onTextChange}
        placeholder="Subject, notes, contact or company…"
        value={text}
      />
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect
          allLabel="All types"
          label="Type"
          onChange={(type) => update({ type })}
          optionLabel={activityTypeLabel}
          options={types}
          value={search.type}
        />
        {search.view === "open" ? (
          <ToggleGroup
            aria-label="Due"
            onValueChange={(value) =>
              update({
                due: DUE_FILTERS.find((filter) => filter.value === value)
                  ?.value,
              })
            }
            type="single"
            value={search.due ?? ""}
            variant="outline"
          >
            {DUE_FILTERS.map((filter) => (
              <ToggleGroupItem
                className="px-3"
                key={filter.value}
                value={filter.value}
              >
                {filter.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : null}
        {hasFilters ? (
          <Button onClick={onClear} size="sm" variant="ghost">
            Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
};

/** Nothing planned at all is good news; nothing matching is a search problem. */
const NoActivities = ({ caughtUp }: { caughtUp: boolean }) => {
  const actions = useCrmActions();
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CalendarCheckIcon />
        </EmptyMedia>
        <EmptyTitle>
          {caughtUp ? "Nothing planned" : "No activities match"}
        </EmptyTitle>
        <EmptyDescription>
          {caughtUp
            ? "You’re all caught up. Plan the next step with someone so it doesn’t slip."
            : "Try a different search, or clear the filters."}
        </EmptyDescription>
      </EmptyHeader>
      {caughtUp ? (
        <EmptyContent>
          <Button
            onClick={() => actions.logActivity({ done: false, type: "Task" })}
            variant="outline"
          >
            Plan a follow-up
          </Button>
        </EmptyContent>
      ) : null}
    </Empty>
  );
};

const ActivityList = ({
  hasFilters,
  search,
}: {
  search: ActivitySearch;
  hasFilters: boolean;
}) => {
  const navigate = route.useNavigate();
  // One bounded subset per view (open plans, a window of history, a search),
  // loaded from FileMaker once and then filtered, sorted and paged in memory.
  const list = useActivityList(search);
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<Activity>();
  const activities = {
    data: list.isLoading ? undefined : list,
    error: activitiesCollection.utils.lastError,
    isError: activitiesCollection.utils.isError && list.total === 0,
    isPending: list.isLoading,
    refetch: () => activitiesCollection.utils.refetch(),
  };

  if (activities.isError) {
    return (
      <QueryError
        error={activities.error}
        onRetry={() => activities.refetch()}
      />
    );
  }
  const found = list.total;
  const somedayRecords = list.onLastPage ? list.someday : [];
  const nothingFound =
    !list.isLoading && found === 0 && list.someday.length === 0;
  const months = search.months ?? HISTORY_MONTHS;

  return (
    <>
      <Card className="py-2">
        <CardContent>
          {activities.isPending ? (
            <div className="flex flex-col gap-3 py-3">
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
              <Skeleton className="h-12" />
            </div>
          ) : null}
          {nothingFound ? (
            <NoActivities caughtUp={search.view === "open" && !hasFilters} />
          ) : null}
          <ul className="flex flex-col divide-y">
            {list.records.map((activity) => (
              <ActivityItem
                activity={activity}
                key={activity.recordId}
                onDelete={confirmDelete}
                showContact
              />
            ))}
          </ul>
          {somedayRecords.length > 0 ? (
            <section aria-label="Someday" className="flex flex-col gap-4">
              <Separator />
              <h2 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                Someday
              </h2>
              <ul className="flex flex-col divide-y">
                {somedayRecords.map((activity) => (
                  <ActivityItem
                    activity={activity}
                    key={activity.recordId}
                    onDelete={confirmDelete}
                    showContact
                  />
                ))}
              </ul>
            </section>
          ) : null}
        </CardContent>
      </Card>
      {found > 0 ? (
        <PaginationBar
          text={paginationActivities}
          onPageChange={(page) =>
            navigate({ search: (previous) => ({ ...previous, page }) })
          }
          page={search.page}
          pageSize={ACTIVITIES_PAGE_SIZE}
          total={found}
        />
      ) : null}
      {search.view === "done" && !search.q ? (
        <div className="flex items-center justify-center gap-3">
          <p className="text-muted-foreground text-sm">
            {`History from the last ${count(months, "month", "months")}.`}
          </p>
          <Button
            onClick={() =>
              navigate({
                replace: true,
                search: (previous) => ({ ...previous, months: months + 3 }),
              })
            }
            size="sm"
            variant="outline"
          >
            Show older history
          </Button>
        </div>
      ) : null}
      <DeleteActivityDialog activity={deleteTarget} {...deleteDialog} />
    </>
  );
};

export const ActivitiesPage = () => {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const actions = useCrmActions();
  const update = useCallback(
    (changes: Partial<ActivitySearch>) => {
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
  const hasFilters = Boolean(search.q || search.type || search.due);

  return (
    <>
      <PageHeader
        actions={
          <>
            <Button
              onClick={() => actions.logActivity({ done: false, type: "Task" })}
              variant="outline"
            >
              <CalendarPlusIcon data-icon="inline-start" />
              Plan follow-up
            </Button>
            <Button onClick={() => actions.logActivity()}>
              <MessageSquarePlusIcon data-icon="inline-start" />
              Log activity
            </Button>
          </>
        }
        description="What’s planned, and everything that has happened, across every contact."
        title="Activities"
      />
      <ActivitiesToolbar
        hasFilters={hasFilters}
        onClear={() => {
          setText("");
          update({ due: undefined, q: undefined, type: undefined });
        }}
        onTextChange={setText}
        search={search}
        text={text}
        update={update}
      />
      <ActivityList hasFilters={hasFilters} search={search} />
    </>
  );
};
