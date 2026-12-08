import type { LucideIcon } from "lucide-react";
import {
  Building2Icon,
  CalendarCheckIcon,
  KanbanIcon,
  LayoutDashboardIcon,
  UsersIcon,
} from "lucide-react";

export interface NavItem {
  title: string;
  to: "/" | "/activities" | "/companies" | "/contacts" | "/pipeline";
  icon: LucideIcon;
}

export const NAV_ITEMS: NavItem[] = [
  { icon: LayoutDashboardIcon, title: "Dashboard", to: "/" },
  { icon: UsersIcon, title: "Contacts", to: "/contacts" },
  { icon: Building2Icon, title: "Companies", to: "/companies" },
  { icon: KanbanIcon, title: "Pipeline", to: "/pipeline" },
  { icon: CalendarCheckIcon, title: "Activities", to: "/activities" },
];

/** True when `pathname` is this item's page or one beneath it. */
export const isActivePath = (pathname: string, to: NavItem["to"]) =>
  to === "/"
    ? pathname === "/"
    : pathname === to || pathname.startsWith(`${to}/`);
