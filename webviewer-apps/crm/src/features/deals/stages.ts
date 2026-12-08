import type { TDeal } from "@/config/schemas/filemaker/Deal";
import { daysFromToday } from "@/lib/format";

/**
 * The pipeline, in order. These mirror the file's `DealStage` value list and
 * the `Probability_calc` field, which FileMaker computes from the same names.
 */
export const DEAL_STAGES = [
  "Lead",
  "Qualified",
  "Proposal",
  "Negotiation",
  "Won",
  "Lost",
] as const;

export type DealStage = (typeof DEAL_STAGES)[number];

const STAGE_LABELS: Partial<Record<string, string>> = {
  Lead: "Lead",
  Lost: "Lost",
  Negotiation: "Negotiation",
  Proposal: "Proposal",
  Qualified: "Qualified",
  Won: "Won",
};

/** How a stored stage reads on screen; one FileMaker added later reads as is. */
export const stageLabel = (stage: string): string =>
  STAGE_LABELS[stage] ?? stage;

/**
 * `Probability_calc`'s table, for the deal form's preview only. Every figure
 * the app shows for a saved deal comes from FileMaker's field, and the
 * verification in templates/crm/README.md checks the two agree.
 */
export const STAGE_PROBABILITY: Readonly<Record<string, number>> = {
  Lead: 0.1,
  Lost: 0,
  Negotiation: 0.75,
  Proposal: 0.5,
  Qualified: 0.25,
  Won: 1,
};

export const OPEN_STAGES = [
  "Lead",
  "Qualified",
  "Proposal",
  "Negotiation",
] as const satisfies readonly DealStage[];

export type OpenStage = (typeof OPEN_STAGES)[number];

export const CLOSED_STAGES = [
  "Won",
  "Lost",
] as const satisfies readonly DealStage[];

export const isDealStage = (value: string): value is DealStage =>
  (DEAL_STAGES as readonly string[]).includes(value);

/** A deal is open until it is won or lost; an unknown stage counts as open. */
export const isOpenStage = (stage: string): boolean =>
  !(CLOSED_STAGES as readonly string[]).includes(stage);

/**
 * The fields to write when a deal moves to `stage`: closing it stamps the
 * close date, and reopening it clears that date again. `previousStage` is
 * undefined for a new deal.
 */
export const stageChange = (
  stage: string,
  previousStage: string | undefined,
  today: string
): Pick<TDeal, "Date_Closed" | "Stage"> | Pick<TDeal, "Stage"> => {
  if (!isOpenStage(stage)) {
    // Saving a closed deal again keeps the day it actually closed.
    return previousStage === stage
      ? { Stage: stage }
      : { Date_Closed: today, Stage: stage };
  }
  const wasClosed = previousStage !== undefined && !isOpenStage(previousStage);
  return wasClosed ? { Date_Closed: "", Stage: stage } : { Stage: stage };
};

/** How soon an expected close counts as "closing soon". */
export const CLOSING_SOON_DAYS = 14;

export type DealHealth =
  | "closed"
  | "closing-soon"
  | "no-date"
  | "on-track"
  | "overdue";

/**
 * Where an open deal stands against its expected close date: past it is
 * overdue, within two weeks is closing soon.
 */
export const dealHealth = (
  deal: Pick<TDeal, "Date_ExpectedClose" | "Stage">,
  now = new Date()
): DealHealth => {
  if (!isOpenStage(deal.Stage)) {
    return "closed";
  }
  const days = daysFromToday(deal.Date_ExpectedClose, now);
  if (days === undefined) {
    return "no-date";
  }
  if (days < 0) {
    return "overdue";
  }
  return days <= CLOSING_SOON_DAYS ? "closing-soon" : "on-track";
};

/** The next stage forward in the pipeline, if there is one before Won. */
export const nextStage = (stage: string): OpenStage | "Won" | undefined => {
  const index = (OPEN_STAGES as readonly string[]).indexOf(stage);
  if (index === -1) {
    return undefined;
  }
  return OPEN_STAGES[index + 1] ?? "Won";
};
