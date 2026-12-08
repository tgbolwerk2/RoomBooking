// The two dnd-kit sensors below are classes, as dnd-kit defines sensors.
// oxlint-disable max-classes-per-file
import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type {
  Announcements,
  CollisionDetection,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
  KeyboardSensorOptions,
  PointerSensorOptions,
  UniqueIdentifier,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMemo, useState } from "react";
import type {
  ComponentProps,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
} from "react";

import { placeDeal, track } from "@/data/mutations";
import { useCrmActions } from "@/features/actions/crm-actions";
import { ContactKeyLink } from "@/features/contacts/contact-key-link";
import { contactName } from "@/features/contacts/contact-name";
import { toNumber } from "@/lib/filemaker";
import {
  formatCurrency,
  formatCurrencyShort,
  formatDate,
  formatNumber,
  formatPercent,
} from "@/lib/format";
import { sumBy } from "@/lib/sum";
import { cn } from "@/lib/utils";

import type { DealItem } from "./api";
import {
  compareBoardOrder,
  moveItem,
  positionOf,
  positionsAfterMove,
} from "./board-order";
import { DealActionsMenu, useMoveDeal } from "./deal-actions-menu";
import { DealHealthBadge } from "./deal-badges";
import { OPEN_STAGES, STAGE_PROBABILITY, stageLabel } from "./stages";

const countText = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

/**
 * # The pipeline board
 *
 * A column per open stage, cards in each column's saved order
 * (board-order.ts). Dragging is dnd-kit's sortable lists: while a card is
 * dragged, the cards of the column it is over move apart to show where it
 * will land, in its own column or another. Dropping saves the move as one
 * FileMaker transaction: the deal's new position, and its new stage when it
 * changed column. The Won and Lost zones close a deal.
 *
 * Space picks a card up from the keyboard, the arrow keys move it and Space
 * drops it; each card's menu also has Move up, Move down and every stage.
 */

type Columns = Record<string, string[]>;

const CLOSE_PREFIX = "close:";

const dealContactName = (deal: DealItem) =>
  contactName({
    Company: deal["Contacts::Company"],
    "First Name": deal["Contacts::First Name"],
    "Last Name": deal["Contacts::Last Name"],
  });

/** A deal's weighted value, as FileMaker calculates it. */
const weighted = (deal: DealItem) => toNumber(deal.AmountWeighted_calc);

// ------------------------------------------------------------------ sensors

/** Never start a drag from the card's menu, which handles its own pointer. */
class CardPointerSensor extends PointerSensor {
  static activators = [
    {
      eventName: "onPointerDown" as const,
      handler: (
        event: ReactPointerEvent,
        options: PointerSensorOptions
      ): boolean => {
        const target = event.nativeEvent.target as Element | null;
        if (target?.closest("[data-no-drag]")) {
          return false;
        }
        return PointerSensor.activators[0]?.handler(event, options) ?? false;
      },
    },
  ];
}

/** Space on the card picks it up; Space on a button inside it presses the button. */
class CardKeyboardSensor extends KeyboardSensor {
  static activators = [
    {
      eventName: "onKeyDown" as const,
      handler: (
        event: ReactKeyboardEvent,
        options: KeyboardSensorOptions,
        context: Parameters<
          (typeof KeyboardSensor.activators)[number]["handler"]
        >[2]
      ): boolean =>
        event.target === event.currentTarget &&
        (KeyboardSensor.activators[0]?.handler(event, options, context) ??
          false),
    },
  ];
}

/** Over a close zone, the pointer decides; elsewhere the nearest card or column. */
const collision: CollisionDetection = (args) => {
  const zone = pointerWithin(args).find((entry) =>
    String(entry.id).startsWith(CLOSE_PREFIX)
  );
  if (zone) {
    return [zone];
  }
  return closestCorners({
    ...args,
    droppableContainers: args.droppableContainers.filter(
      (container) => !String(container.id).startsWith(CLOSE_PREFIX)
    ),
  });
};

// -------------------------------------------------------------------- cards

interface DealCardViewProps extends ComponentProps<"li"> {
  deal: DealItem;
  menu?: React.ReactNode;
  lifted?: boolean;
}

const DealCardView = ({
  className,
  deal,
  lifted,
  menu,
  ...props
}: DealCardViewProps) => {
  const actions = useCrmActions();
  const company = deal["Contacts::Company"];
  const name = dealContactName(deal);
  return (
    <li
      className={cn(
        "bg-card hover:border-ring/40 flex touch-manipulation flex-col gap-2 rounded-lg border p-3 shadow-xs select-none",
        deal.recordId ? "cursor-grab" : "cursor-progress",
        lifted &&
          "border-ring/60 ring-ring/20 cursor-grabbing shadow-lg ring-2",
        className
      )}
      {...props}
    >
      <div className="flex items-start gap-2">
        <button
          className="min-w-0 flex-1 text-left text-sm font-medium break-words hover:underline"
          onClick={() => actions.editDeal(deal)}
          type="button"
        >
          {deal.Name}
        </button>
        {menu}
      </div>
      <div className="text-muted-foreground flex min-w-0 flex-col text-xs">
        <ContactKeyLink className="font-normal" contactKey={deal.ID_Contact}>
          {name}
        </ContactKeyLink>
        {company && company !== name ? (
          <span className="truncate">{company}</span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-sm font-semibold tabular-nums">
          {formatCurrency(toNumber(deal.Amount))}
        </span>
        <span className="text-muted-foreground">
          {deal.Date_ExpectedClose
            ? formatDate(deal.Date_ExpectedClose)
            : "No close date"}
        </span>
      </div>
      <DealHealthBadge deal={deal} />
    </li>
  );
};

const SortableDealCard = ({
  count,
  deal,
  index,
  onDelete,
  onReorder,
}: {
  deal: DealItem;
  index: number;
  count: number;
  onDelete: (deal: DealItem) => void;
  onReorder: (deal: DealItem, step: -1 | 1) => void;
}) => {
  const {
    attributes,
    isDragging,
    listeners,
    setNodeRef,
    transform,
    transition,
  } = useSortable({
    // A deal FileMaker is still creating cannot be saved anywhere yet.
    disabled: !deal.recordId,
    id: deal.ID,
  });
  return (
    <DealCardView
      aria-label={`${deal.Name}, ${formatCurrency(toNumber(deal.Amount))}`}
      className={cn(isDragging && "border-dashed opacity-40 shadow-none")}
      deal={deal}
      menu={
        <span data-no-drag>
          <DealActionsMenu
            deal={deal}
            onDelete={onDelete}
            onMoveDown={
              index < count - 1 ? () => onReorder(deal, 1) : undefined
            }
            onMoveUp={index > 0 ? () => onReorder(deal, -1) : undefined}
          />
        </span>
      }
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
    />
  );
};

// ------------------------------------------------------------------ columns

/**
 * The stage's rollup: its value and weighted value, and a bar showing its
 * share of the whole open pipeline. The bar repeats the figure beside it, so
 * it is decoration for the eye, not the only place the number lives.
 */
const StageRollup = ({
  deals,
  pipelineTotal,
  stage,
}: {
  deals: DealItem[];
  pipelineTotal: number;
  stage: string;
}) => {
  const total = sumBy(deals, (deal) => toNumber(deal.Amount));
  const share = pipelineTotal > 0 ? total / pipelineTotal : 0;
  const probability = STAGE_PROBABILITY[stage];
  return (
    <header className="flex flex-col gap-1.5 px-1">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold">
          {stageLabel(stage)}{" "}
          <span className="text-muted-foreground font-normal tabular-nums">
            {formatNumber(deals.length)}
          </span>
        </h2>
        <span className="text-xs font-medium tabular-nums">
          {formatCurrencyShort(total)}
        </span>
      </div>
      <div
        aria-hidden
        className="bg-background h-1.5 overflow-hidden rounded-full"
        title={`${stageLabel(stage)}: ${formatPercent(share)} of the open pipeline`}
      >
        <div
          className="bg-primary h-full rounded-full transition-[width]"
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </div>
      <p className="text-muted-foreground flex justify-between gap-2 text-xs tabular-nums">
        <span>{`${formatPercent(share)} of pipeline`}</span>
        <span>
          {`${formatCurrencyShort(sumBy(deals, weighted))} weighted`}
          {probability === undefined ? "" : ` · ${formatPercent(probability)}`}
        </span>
      </p>
    </header>
  );
};

const StageColumn = ({
  deals,
  dragging,
  onDelete,
  onReorder,
  pipelineTotal,
  stage,
}: {
  stage: string;
  deals: DealItem[];
  dragging: boolean;
  pipelineTotal: number;
  onDelete: (deal: DealItem) => void;
  onReorder: (deal: DealItem, step: -1 | 1) => void;
}) => {
  const { isOver, setNodeRef } = useDroppable({ id: stage });
  return (
    <section
      aria-label={`${stageLabel(stage)}: ${countText(deals.length, "deal", "deals")}`}
      className={cn(
        "bg-muted/50 flex min-w-64 flex-1 flex-col gap-3 rounded-xl border border-transparent p-3 transition-colors",
        dragging && isOver && "border-ring/50 bg-muted"
      )}
      ref={setNodeRef}
    >
      <StageRollup deals={deals} pipelineTotal={pipelineTotal} stage={stage} />
      <SortableContext
        items={deals.map((deal) => deal.ID)}
        strategy={verticalListSortingStrategy}
      >
        <ul className="flex min-h-16 flex-col gap-2">
          {deals.map((deal, index) => (
            <SortableDealCard
              count={deals.length}
              deal={deal}
              index={index}
              key={deal.ID}
              onDelete={onDelete}
              onReorder={onReorder}
            />
          ))}
        </ul>
      </SortableContext>
      {deals.length === 0 ? (
        <p className="text-muted-foreground -mt-14 px-1 py-4 text-center text-xs">
          {dragging ? "Drop here" : "No deals at this stage."}
        </p>
      ) : null}
    </section>
  );
};

/** Where a card is dropped to close its deal; the board shows open stages only. */
const CloseZone = ({
  dragging,
  outcome,
}: {
  dragging: boolean;
  outcome: "Won" | "Lost";
}) => {
  const { isOver, setNodeRef } = useDroppable({
    id: `${CLOSE_PREFIX}${outcome}`,
  });
  return (
    <div
      className={cn(
        "text-muted-foreground hidden items-center justify-center rounded-lg border border-dashed px-6 py-2 text-xs transition-colors sm:flex",
        dragging && "border-ring/50 text-foreground",
        isOver && "border-ring bg-muted"
      )}
      ref={setNodeRef}
    >
      {`Drop here to mark ${stageLabel(outcome)}`}
    </div>
  );
};

/** The open pipeline at a glance, from the deals in memory. */
const PipelineSummary = ({ records }: { records: DealItem[] }) => {
  const total = sumBy(records, (deal) => toNumber(deal.Amount));
  const figures = [
    [
      "Open pipeline",
      formatCurrency(total),
      countText(records.length, "deal", "deals"),
    ],
    [
      "Weighted forecast",
      formatCurrency(sumBy(records, weighted)),
      "by stage probability",
    ],
    [
      "Average deal",
      formatCurrency(records.length > 0 ? total / records.length : 0),
      "open deals only",
    ],
  ] as const;
  return (
    <dl className="grid grid-cols-3 gap-2 sm:gap-3">
      {figures.map(([label, value, hint]) => (
        <div
          className="bg-card min-w-0 rounded-xl border px-3 py-3 sm:px-4"
          key={label}
        >
          <dt className="text-muted-foreground text-xs">{label}</dt>
          <dd className="truncate text-base font-semibold tracking-tight tabular-nums sm:text-xl">
            {value}
          </dd>
          <dd className="text-muted-foreground text-xs">{hint}</dd>
        </div>
      ))}
    </dl>
  );
};

// -------------------------------------------------------------------- board

/** Each stage's deal keys, in board order. */
const columnsOf = (records: DealItem[]): Columns =>
  Object.fromEntries(
    OPEN_STAGES.map((stage) => [
      stage,
      records
        .filter((deal) => deal.Stage === stage)
        .toSorted(compareBoardOrder)
        .map((deal) => deal.ID),
    ])
  );

/** The column holding `id`, or `id` itself when it is a column. */
const columnOf = (columns: Columns, id: UniqueIdentifier) => {
  const key = String(id);
  if (key in columns) {
    return key;
  }
  return Object.keys(columns).find((stage) => columns[stage]?.includes(key));
};

/** `columns` with `id` moved into `target`, before `overId` or at its end. */
const moveAcross = (
  columns: Columns,
  id: string,
  target: string,
  overId: string
): Columns => {
  const next: Columns = {};
  for (const [stage, ids] of Object.entries(columns)) {
    next[stage] = ids.filter((item) => item !== id);
  }
  const into = next[target] ?? [];
  const at = into.indexOf(overId);
  next[target] = at === -1 ? [...into, id] : into.toSpliced(at, 0, id);
  return next;
};

export const PipelineBoard = ({
  onDelete,
  records,
}: {
  records: DealItem[];
  onDelete: (deal: DealItem) => void;
}) => {
  const move = useMoveDeal();
  const settled = useMemo(() => columnsOf(records), [records]);
  const byId = useMemo(
    () => new Map(records.map((deal) => [deal.ID, deal])),
    [records]
  );
  // While a card is held, the board shows where it would land.
  const [drag, setDrag] = useState<{ id: string; columns: Columns }>();
  const columns = drag?.columns ?? settled;
  const sensors = useSensors(
    useSensor(CardPointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(CardKeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );
  const pipelineTotal = sumBy(records, (deal) => toNumber(deal.Amount));
  const active = drag ? byId.get(drag.id) : undefined;

  /** Save `deal` at its place in `ids`, the column `stage` in its new order. */
  const place = (deal: DealItem, stage: string, ids: string[]) => {
    const positions = new Map(
      ids.map((id) => [id, positionOf(byId.get(id) ?? {})])
    );
    const updates = positionsAfterMove(ids, deal.ID, positions);
    if (updates.length === 0 && stage === deal.Stage) {
      return;
    }
    const moved = stage !== deal.Stage;
    void track(placeDeal(deal, stage, updates), {
      failure: `Couldn’t move ${deal.Name}`,
      success: moved ? `${deal.Name} moved to ${stageLabel(stage)}` : undefined,
    });
  };

  const reorder = (deal: DealItem, step: -1 | 1) => {
    const ids = settled[deal.Stage] ?? [];
    const from = ids.indexOf(deal.ID);
    const to = from + step;
    if (from === -1 || to < 0 || to >= ids.length) {
      return;
    }
    place(deal, deal.Stage, moveItem(ids, from, to));
  };

  const onDragStart = ({ active: held }: DragStartEvent) => {
    setDrag({ columns: settled, id: String(held.id) });
  };

  const onDragOver = ({ active: held, over }: DragOverEvent) => {
    if (!(drag && over) || String(over.id).startsWith(CLOSE_PREFIX)) {
      return;
    }
    const from = columnOf(drag.columns, held.id);
    const to = columnOf(drag.columns, over.id);
    if (from && to && from !== to) {
      setDrag({
        ...drag,
        columns: moveAcross(drag.columns, drag.id, to, String(over.id)),
      });
    }
  };

  const onDragEnd = ({ over }: DragEndEvent) => {
    const current = drag;
    setDrag(undefined);
    const deal = current ? byId.get(current.id) : undefined;
    if (!(current && deal && over)) {
      return;
    }
    const overId = String(over.id);
    if (overId.startsWith(CLOSE_PREFIX)) {
      move.mutate({ deal, stage: overId.slice(CLOSE_PREFIX.length) });
      return;
    }
    const stage = columnOf(current.columns, overId);
    const ids = stage ? (current.columns[stage] ?? []) : [];
    if (!stage) {
      return;
    }
    const from = ids.indexOf(deal.ID);
    const to = overId === stage ? ids.length - 1 : ids.indexOf(overId);
    place(
      deal,
      stage,
      from === to || to === -1 ? ids : moveItem(ids, from, to)
    );
  };

  const where = (id: UniqueIdentifier | undefined) => {
    if (id === undefined) {
      return "nowhere";
    }
    const key = String(id);
    if (key.startsWith(CLOSE_PREFIX)) {
      return `the ${stageLabel(key.slice(CLOSE_PREFIX.length))} zone`;
    }
    const stage = drag ? columnOf(drag.columns, key) : undefined;
    const ids = stage && drag ? (drag.columns[stage] ?? []) : [];
    const index = ids.indexOf(drag?.id ?? "");
    return stage
      ? `${stageLabel(stage)}, position ${index + 1} of ${ids.length}`
      : "the board";
  };
  const nameOf = (id: UniqueIdentifier) =>
    byId.get(String(id))?.Name ?? "the deal";
  const announcements: Announcements = {
    onDragCancel: ({ active: held }) =>
      `${nameOf(held.id)} was put back where it was.`,
    onDragEnd: ({ active: held, over }) =>
      `${nameOf(held.id)} dropped in ${where(over?.id)}.`,
    onDragOver: ({ active: held, over }) =>
      `${nameOf(held.id)} is over ${where(over?.id)}.`,
    onDragStart: ({ active: held }) => `Picked up ${nameOf(held.id)}.`,
  };

  return (
    <DndContext
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "To pick up a deal, press Space. Use the arrow keys to move it, Space to drop it, or Escape to put it back.",
        },
      }}
      collisionDetection={collision}
      onDragCancel={() => setDrag(undefined)}
      onDragEnd={onDragEnd}
      onDragOver={onDragOver}
      onDragStart={onDragStart}
      sensors={sensors}
    >
      <PipelineSummary records={records} />
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-muted-foreground mr-auto text-sm" aria-live="polite">
          {`${countText(records.length, "open deal", "open deals")} worth ${formatCurrency(pipelineTotal)}.`}{" "}
          <span className="hidden sm:inline">
            Drag a card to reorder it or move it to another stage.
          </span>
        </p>
        <CloseZone dragging={Boolean(drag)} outcome="Won" />
        <CloseZone dragging={Boolean(drag)} outcome="Lost" />
      </div>
      <div className="-mx-4 flex gap-4 overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6">
        {OPEN_STAGES.map((stage) => (
          <StageColumn
            deals={(columns[stage] ?? []).flatMap((id) => {
              const deal = byId.get(id);
              return deal ? [deal] : [];
            })}
            dragging={Boolean(drag)}
            key={stage}
            onDelete={onDelete}
            onReorder={reorder}
            pipelineTotal={pipelineTotal}
            stage={stage}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={{ duration: 180 }}>
        {active ? (
          <ul>
            <DealCardView className="rotate-1" deal={active} lifted />
          </ul>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
};
