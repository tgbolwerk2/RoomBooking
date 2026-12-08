import { getRouteApi } from "@tanstack/react-router";
import { HandCoinsIcon } from "lucide-react";
import { useCallback } from "react";

import { PageHeader } from "@/components/page-header";
import { PaginationBar } from "@/components/pagination-bar";
import { QueryError } from "@/components/query-error";
import { SearchInput } from "@/components/search-input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { dealsCollection } from "@/data/collections";
import { liveState } from "@/data/live-state";
import { useCrmActions } from "@/features/actions/crm-actions";
import { ContactKeyLink } from "@/features/contacts/contact-key-link";
import { contactName } from "@/features/contacts/contact-name";
import {
  CLOSED_PAGE_SIZE,
  useClosedDeals,
  usePipeline,
} from "@/features/deals/api";
import type { DealItem } from "@/features/deals/api";
import { DealActionsMenu } from "@/features/deals/deal-actions-menu";
import { DealStageBadge } from "@/features/deals/deal-badges";
import { DeleteDealDialog } from "@/features/deals/delete-deal-dialog";
import { PipelineBoard } from "@/features/deals/pipeline-board";
import type { PipelineSearch } from "@/features/deals/search";
import { OPEN_STAGES, stageLabel } from "@/features/deals/stages";
import { useDeleteTarget } from "@/hooks/use-delete-target";
import { useSearchText } from "@/hooks/use-search-text";
import { toNumber } from "@/lib/filemaker";
import { formatCurrency, formatDate } from "@/lib/format";

const paginationDeals = {
  none: "No deals",
  range: (first: string, last: string, total: string) =>
    `${first}–${last} of ${total} deals`,
};

const route = getRouteApi("/pipeline");

const dealContactName = (deal: DealItem) =>
  contactName({
    Company: deal["Contacts::Company"],
    "First Name": deal["Contacts::First Name"],
    "Last Name": deal["Contacts::Last Name"],
  });

const Board = ({ search }: { search: PipelineSearch }) => {
  // Every open deal is in memory, so a search or a drop answers at once.
  const live = liveState(usePipeline(search.q), dealsCollection);
  const pipeline = {
    ...live,
    data: live.data ? { records: live.data } : undefined,
  };
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<DealItem>();

  if (pipeline.isError) {
    return (
      <QueryError error={pipeline.error} onRetry={() => pipeline.refetch()} />
    );
  }
  if (pipeline.isPending) {
    return (
      <div className="flex gap-4 overflow-hidden">
        {OPEN_STAGES.map((stage) => (
          <Skeleton className="h-96 min-w-64 flex-1" key={stage} />
        ))}
      </div>
    );
  }
  return (
    <>
      <PipelineBoard
        onDelete={confirmDelete}
        records={pipeline.data?.records ?? []}
      />
      <DeleteDealDialog deal={deleteTarget} {...deleteDialog} />
    </>
  );
};

const ClosedDeals = ({
  search,
  update,
}: {
  search: PipelineSearch;
  update: (changes: Partial<PipelineSearch>) => void;
}) => {
  const navigate = route.useNavigate();
  const page = useClosedDeals(search);
  const closed = {
    data: page.isLoading ? undefined : page,
    error: dealsCollection.utils.lastError,
    isError: dealsCollection.utils.isError,
    isPending: page.isLoading,
    refetch: () => dealsCollection.utils.refetch(),
  };
  const [deleteTarget, confirmDelete, deleteDialog] =
    useDeleteTarget<DealItem>();
  return (
    <>
      <ToggleGroup
        aria-label="Outcome"
        className="w-fit"
        onValueChange={(value) =>
          update({
            outcome: value === "Won" || value === "Lost" ? value : undefined,
          })
        }
        type="single"
        value={search.outcome ?? ""}
        variant="outline"
      >
        <ToggleGroupItem className="px-3" value="Won">
          {stageLabel("Won")}
        </ToggleGroupItem>
        <ToggleGroupItem className="px-3" value="Lost">
          {stageLabel("Lost")}
        </ToggleGroupItem>
      </ToggleGroup>
      {closed.isError ? (
        <QueryError error={closed.error} onRetry={() => closed.refetch()} />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Deal</TableHead>
                <TableHead className="hidden md:table-cell">Contact</TableHead>
                <TableHead>Outcome</TableHead>
                <TableHead className="hidden sm:table-cell">Closed</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="w-10">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {closed.isPending ? (
                <TableRow>
                  <TableCell colSpan={6}>
                    <Skeleton className="h-24" />
                  </TableCell>
                </TableRow>
              ) : (
                (closed.data?.records ?? []).map((deal) => (
                  <TableRow key={deal.recordId}>
                    <TableCell className="max-w-64 truncate font-medium">
                      {deal.Name}
                    </TableCell>
                    <TableCell className="hidden max-w-56 md:table-cell">
                      <ContactKeyLink
                        className="font-normal"
                        contactKey={deal.ID_Contact}
                      >
                        {dealContactName(deal)}
                      </ContactKeyLink>
                    </TableCell>
                    <TableCell>
                      <DealStageBadge stage={deal.Stage} />
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden sm:table-cell">
                      {formatDate(deal.Date_Closed)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(toNumber(deal.Amount))}
                    </TableCell>
                    <TableCell>
                      <DealActionsMenu deal={deal} onDelete={confirmDelete} />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          {closed.data?.total === 0 ? (
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No closed deals</EmptyTitle>
                <EmptyDescription>
                  {`Deals marked ${stageLabel("Won")} or ${stageLabel("Lost")} appear here.`}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : null}
        </Card>
      )}
      {closed.data && closed.data.total > 0 ? (
        <PaginationBar
          text={paginationDeals}
          onPageChange={(next) =>
            navigate({ search: (previous) => ({ ...previous, page: next }) })
          }
          page={search.page}
          pageSize={CLOSED_PAGE_SIZE}
          total={closed.data.total}
        />
      ) : null}
      <DeleteDealDialog deal={deleteTarget} {...deleteDialog} />
    </>
  );
};

export const PipelinePage = () => {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const actions = useCrmActions();
  const update = useCallback(
    (changes: Partial<PipelineSearch>) => {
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

  return (
    <>
      <PageHeader
        actions={
          <Button onClick={() => actions.newDeal()}>
            <HandCoinsIcon data-icon="inline-start" />
            New deal
          </Button>
        }
        description="Every open opportunity by stage, and what you’ve won and lost."
        title="Pipeline"
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs
          onValueChange={(view) =>
            update({ view: view === "closed" ? "closed" : "board" })
          }
          value={search.view}
        >
          <TabsList>
            <TabsTrigger value="board">Open</TabsTrigger>
            <TabsTrigger value="closed">Won and lost</TabsTrigger>
          </TabsList>
        </Tabs>
        <SearchInput
          label="Search deals"
          onChange={setText}
          placeholder="Deal, contact or company…"
          value={text}
        />
      </div>
      {search.view === "board" ? (
        <Board search={search} />
      ) : (
        <ClosedDeals search={search} update={update} />
      )}
    </>
  );
};
