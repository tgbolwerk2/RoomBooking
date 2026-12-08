import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SortableHeaderProps {
  children: ReactNode;
  active: boolean;
  direction: "asc" | "desc";
  onSort: () => void;
  align?: "end" | "start";
}

/** A column heading that sorts the table; `aria-sort` belongs on its `<th>`. */
export const SortableHeader = ({
  active,
  align = "start",
  children,
  direction,
  onSort,
}: SortableHeaderProps) => {
  let Icon = ArrowUpDownIcon;
  if (active) {
    Icon = direction === "asc" ? ArrowUpIcon : ArrowDownIcon;
  }
  return (
    <Button
      className={cn(
        "-mx-2 h-8 px-2",
        align === "end" && "flex-row-reverse",
        !active && "text-muted-foreground"
      )}
      onClick={onSort}
      size="sm"
      variant="ghost"
    >
      {children}
      <Icon
        aria-hidden
        className={cn(!active && "opacity-50")}
        data-icon={align === "end" ? "inline-start" : "inline-end"}
      />
    </Button>
  );
};

export const ariaSort = (active: boolean, direction: "asc" | "desc") => {
  if (!active) {
    return "none" as const;
  }
  return direction === "asc" ? ("ascending" as const) : ("descending" as const);
};
