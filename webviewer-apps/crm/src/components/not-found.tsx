import { Link } from "@tanstack/react-router";
import { CompassIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

export const NotFound = () => (
  <Empty>
    <EmptyHeader>
      <EmptyMedia variant="icon">
        <CompassIcon />
      </EmptyMedia>
      <EmptyTitle>Page not found</EmptyTitle>
      <EmptyDescription>
        There’s nothing here. It may have moved, or the link is out of date.
      </EmptyDescription>
    </EmptyHeader>
    <EmptyContent>
      <Button asChild>
        <Link to="/">Go to the dashboard</Link>
      </Button>
    </EmptyContent>
  </Empty>
);
