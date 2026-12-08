import type { LucideIcon, LucideProps } from "lucide-react";
import {
  ActivityIcon,
  CircleCheckBigIcon,
  MailIcon,
  PhoneIcon,
  StickyNoteIcon,
  UsersIcon,
} from "lucide-react";
import { createElement } from "react";

import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  Call: PhoneIcon,
  Email: MailIcon,
  Meeting: UsersIcon,
  Note: StickyNoteIcon,
  Task: CircleCheckBigIcon,
};

/** The icon for an activity type; a type FileMaker adds later gets a generic one. */
export const activityIcon = (type: string): LucideIcon =>
  ICONS[type] ?? ActivityIcon;

/** The icon for an activity type, as an element. */
export const ActivityGlyph = ({
  type,
  ...props
}: LucideProps & { type: string }) => createElement(activityIcon(type), props);

/** An activity type's icon in a soft circle, for timelines and lists. */
export const ActivityTypeIcon = ({
  className,
  type,
}: {
  type: string;
  className?: string;
}) => (
  <span
    aria-hidden
    className={cn(
      "bg-muted text-muted-foreground flex size-8 shrink-0 items-center justify-center rounded-full",
      className
    )}
  >
    <ActivityGlyph className="size-4" type={type} />
  </span>
);
