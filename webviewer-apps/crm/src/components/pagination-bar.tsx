import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";

interface PaginationBarProps {
  page: number;
  pageSize: number;
  total: number;
  /** What the count reads, with nothing and with a range of items. */
  text: {
    none: string;
    range: (first: string, last: string, total: string) => string;
  };
  onPageChange: (page: number) => void;
}

export const PaginationBar = ({
  onPageChange,
  page,
  pageSize,
  text,
  total,
}: PaginationBarProps) => {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <div className="text-muted-foreground flex items-center justify-between gap-4 text-sm">
      <p aria-live="polite">
        {total === 0
          ? text.none
          : text.range(
              formatNumber(first),
              formatNumber(last),
              formatNumber(total)
            )}
      </p>
      {pages > 1 ? (
        <div className="flex items-center gap-2">
          <Button
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            size="icon-sm"
            variant="outline"
          >
            <ChevronLeftIcon />
          </Button>
          <span className="tabular-nums">
            {`Page ${formatNumber(page)} of ${formatNumber(pages)}`}
          </span>
          <Button
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => onPageChange(page + 1)}
            size="icon-sm"
            variant="outline"
          >
            <ChevronRightIcon />
          </Button>
        </div>
      ) : null}
    </div>
  );
};
