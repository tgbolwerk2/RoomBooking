import type { ReactElement } from "react";
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";

import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import type { ChartConfig } from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { CONVERSATION_TYPES } from "@/features/activities/rules";
import type { ConversationType } from "@/features/activities/rules";
import { formatDayMonth, formatNumber } from "@/lib/format";

import { fromIso } from "./api";
import type { ConversationWeek } from "./api";

/**
 * Call, email and meeting, in that fixed order, from the palette validated in
 * index.css. The order is the CVD-safety mechanism: never reorder or cycle it.
 */
const chartConfig = {
  Call: {
    color: "var(--activity-call)",
    label: "Calls",
  },
  Email: {
    color: "var(--activity-email)",
    label: "Emails",
  },
  Meeting: {
    color: "var(--activity-meeting)",
    label: "Meetings",
  },
} satisfies ChartConfig;

/** Columns stay thin; the band's leftover is air. */
const MAX_BAR = 24;
/** The surface gap between stacked segments, in the card's own colour. */
const SEGMENT_GAP = 2;

type ChartRow = { label: string; week: string; total: number } & Record<
  ConversationType,
  number
>;

const toRows = (weeks: ConversationWeek[]): ChartRow[] =>
  weeks.map((week) => ({
    ...week.counts,
    label: formatDayMonth(fromIso(week.week)),
    total: week.counts.Call + week.counts.Email + week.counts.Meeting,
    week: week.week,
  }));

interface TooltipProps {
  active?: boolean;
  payload?: { payload?: ChartRow }[];
}

const ConversationTooltip = ({ active, payload }: TooltipProps) => {
  const row = payload?.[0]?.payload;
  if (!(active && row)) {
    return null;
  }
  return (
    <div className="bg-background border-border/50 grid min-w-40 gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl">
      <p className="font-medium">{`Week of ${row.label}`}</p>
      {CONVERSATION_TYPES.toReversed().map((type) => (
        <div className="flex items-center gap-2" key={type}>
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-[2px]"
            style={{ background: chartConfig[type].color }}
          />
          <span className="text-muted-foreground">
            {chartConfig[type].label}
          </span>
          <span className="ml-auto font-medium tabular-nums">
            {formatNumber(row[type])}
          </span>
        </div>
      ))}
      <div className="border-border/50 flex justify-between border-t pt-1.5">
        <span className="text-muted-foreground">Total</span>
        <span className="font-medium tabular-nums">
          {formatNumber(row.total)}
        </span>
      </div>
    </div>
  );
};

/**
 * The topmost non-empty segment of a week gets the rounded data-end, so the
 * column is rounded at its tip whichever series happens to be on top.
 */
const topSeries = (row: ChartRow): ConversationType | undefined =>
  CONVERSATION_TYPES.toReversed().find((type) => row[type] > 0);

interface SegmentProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  payload?: ChartRow;
}

/**
 * One stacked segment. Every segment but the column's top one gives up
 * `SEGMENT_GAP` pixels at its upper edge, so neighbours never touch; the top
 * one gets the 4px rounded data-end, and the baseline stays square.
 */
const Segment = ({
  height = 0,
  payload,
  type,
  width = 0,
  x = 0,
  y = 0,
}: SegmentProps & { type: ConversationType }) => {
  if (height <= 0 || !payload) {
    return <g />;
  }
  const isTop = topSeries(payload) === type;
  const top = y + (isTop ? 0 : SEGMENT_GAP);
  const bottom = y + height;
  const radius = isTop ? Math.min(4, bottom - top, width / 2) : 0;
  return (
    <path
      d={`M${x},${bottom} V${top + radius} Q${x},${top} ${x + radius},${top} H${x + width - radius} Q${x + width},${top} ${x + width},${top + radius} V${bottom} Z`}
      fill={`var(--color-${type})`}
    />
  );
};

/** Recharts takes a render function per series; made once, not per render. */
const SEGMENT_SHAPES = Object.fromEntries(
  CONVERSATION_TYPES.map((type) => [
    type,
    (props: SegmentProps) => <Segment {...props} type={type} />,
  ])
) as Record<ConversationType, (props: SegmentProps) => ReactElement>;

/** Calls, emails and meetings per week, stacked from one baseline. */
export const ConversationChart = ({ weeks }: { weeks: ConversationWeek[] }) => {
  const rows = toRows(weeks);
  return (
    <ChartContainer className="aspect-auto h-64 w-full" config={chartConfig}>
      <BarChart
        accessibilityLayer
        data={rows}
        margin={{ left: -16, right: 4, top: 8 }}
      >
        <CartesianGrid strokeOpacity={0.5} vertical={false} />
        <XAxis
          axisLine={false}
          dataKey="label"
          interval="preserveStartEnd"
          minTickGap={16}
          tickLine={false}
          tickMargin={8}
        />
        <YAxis
          allowDecimals={false}
          axisLine={false}
          tickFormatter={(value: number) => formatNumber(value)}
          tickLine={false}
          width={40}
        />
        <ChartTooltip
          content={<ConversationTooltip />}
          cursor={{ fill: "var(--muted)", opacity: 0.6 }}
        />
        {CONVERSATION_TYPES.map((type) => (
          <Bar
            dataKey={type}
            fill={`var(--color-${type})`}
            isAnimationActive={false}
            key={type}
            maxBarSize={MAX_BAR}
            shape={SEGMENT_SHAPES[type]}
            stackId="conversations"
          />
        ))}
      </BarChart>
    </ChartContainer>
  );
};

export const ConversationLegend = () => (
  <div className="text-muted-foreground flex flex-wrap items-center gap-4 text-xs">
    {CONVERSATION_TYPES.map((type) => (
      <span className="flex items-center gap-1.5" key={type}>
        <span
          aria-hidden
          className="size-2.5 rounded-[2px]"
          style={{ background: chartConfig[type].color }}
        />
        {chartConfig[type].label}
      </span>
    ))}
  </div>
);

/** The same numbers as the chart, for exact values or a screen reader. */
export const ConversationTable = ({ weeks }: { weeks: ConversationWeek[] }) => (
  <div className="max-h-64 overflow-y-auto">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Week of</TableHead>
          {CONVERSATION_TYPES.map((type) => (
            <TableHead className="text-right" key={type}>
              {chartConfig[type].label}
            </TableHead>
          ))}
          <TableHead className="text-right">Total</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {toRows(weeks)
          .toReversed()
          .map((row) => (
            <TableRow key={row.week}>
              <TableCell>{row.label}</TableCell>
              {CONVERSATION_TYPES.map((type) => (
                <TableCell className="text-right tabular-nums" key={type}>
                  {formatNumber(row[type])}
                </TableCell>
              ))}
              <TableCell className="text-right font-medium tabular-nums">
                {formatNumber(row.total)}
              </TableCell>
            </TableRow>
          ))}
      </TableBody>
    </Table>
  </div>
);
