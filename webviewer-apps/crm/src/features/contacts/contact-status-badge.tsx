import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import { statusLabel } from "./contact-name";

/**
 * How each of the file's `ContactStatus` values looks. A status FileMaker adds
 * later still shows, as a plain outline badge; the label always carries it.
 */
const STATUS_STYLES: Record<string, string> = {
  Customer: "border-transparent bg-tint-green text-tint-green-foreground",
  Inactive: "text-muted-foreground",
  Lead: "border-transparent bg-tint-blue text-tint-blue-foreground",
  Partner: "border-transparent bg-tint-violet text-tint-violet-foreground",
  Prospect: "border-transparent bg-tint-amber text-tint-amber-foreground",
};

export const ContactStatusBadge = ({
  className,
  status,
}: {
  status: string;
  className?: string;
}) =>
  status ? (
    <Badge className={cn(STATUS_STYLES[status], className)} variant="outline">
      {statusLabel(status)}
    </Badge>
  ) : null;
