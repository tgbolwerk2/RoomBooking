import {
  CalendarClockIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  CircleXIcon,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { TDeal } from "@/config/schemas/filemaker/Deal";
import { cn } from "@/lib/utils";

import { dealHealth, stageLabel } from "./stages";

/**
 * Open stages fill in with the brand colour as a deal moves along; Won and
 * Lost carry an icon as well, so the outcome never rests on colour alone.
 */
const STAGE_STYLES: Record<string, string> = {
  Lead: "text-muted-foreground",
  Lost: "text-muted-foreground border-dashed",
  Negotiation: "bg-primary text-primary-foreground border-transparent",
  Proposal: "bg-primary/25 text-foreground border-transparent",
  Qualified: "bg-primary/10 text-foreground border-transparent",
  Won: "border-transparent bg-tint-green text-tint-green-foreground",
};

export const DealStageBadge = ({
  className,
  stage,
}: {
  stage: string;
  className?: string;
}) => (
  <Badge className={cn(STAGE_STYLES[stage], className)} variant="outline">
    {stage === "Won" ? <CircleCheckIcon /> : null}
    {stage === "Lost" ? <CircleXIcon /> : null}
    {stage ? stageLabel(stage) : "No stage"}
  </Badge>
);

/** "Overdue" or "Closing soon" for an open deal; nothing when it is on track. */
export const DealHealthBadge = ({
  deal,
}: {
  deal: Pick<TDeal, "Date_ExpectedClose" | "Stage">;
}) => {
  const health = dealHealth(deal);
  if (health === "overdue") {
    return (
      <Badge
        className="bg-warning text-warning-foreground border-transparent"
        variant="outline"
      >
        <CircleAlertIcon />
        Overdue
      </Badge>
    );
  }
  if (health === "closing-soon") {
    return (
      <Badge variant="outline">
        <CalendarClockIcon />
        Closing soon
      </Badge>
    );
  }
  return null;
};
