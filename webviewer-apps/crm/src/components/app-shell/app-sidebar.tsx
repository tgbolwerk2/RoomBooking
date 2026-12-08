import { useQuery } from "@tanstack/react-query";
import { Link, useRouterState } from "@tanstack/react-router";
import { HandshakeIcon } from "lucide-react";

import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { dashboardQueries } from "@/features/dashboard/api";
import { formatNumber } from "@/lib/format";

import { isActivePath, NAV_ITEMS } from "./nav-items";

export const AppSidebar = () => {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  });
  const { setOpenMobile } = useSidebar();
  // The dashboard's own query, run only while the dashboard is open: FileMaker
  // performs one script at a time, so the badge must not queue the whole
  // dashboard behind every other page. Elsewhere it shows the last count.
  const summary = useQuery({
    ...dashboardQueries.page(),
    enabled: pathname === "/",
    select: (page) => page.tasks,
  });
  // On narrow screens the sidebar is an overlay; close it once a page is chosen.
  const closeOverlay = () => setOpenMobile(false);
  const overdue = summary.data?.overdue ?? 0;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild size="lg">
              <Link onClick={closeOverlay} to="/">
                <div className="bg-primary text-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
                  <HandshakeIcon className="size-4" />
                </div>
                <div className="flex flex-col gap-0.5 leading-none">
                  <span className="font-semibold">CRM</span>
                  <span className="text-muted-foreground text-xs">
                    Contacts and pipeline
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Work</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {NAV_ITEMS.map((item) => (
                <SidebarMenuItem key={item.to}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActivePath(pathname, item.to)}
                    tooltip={item.title}
                  >
                    <Link onClick={closeOverlay} to={item.to}>
                      <item.icon />
                      <span>{item.title}</span>
                    </Link>
                  </SidebarMenuButton>
                  {item.to === "/activities" && overdue > 0 ? (
                    <SidebarMenuBadge
                      aria-label={`${formatNumber(overdue)} overdue`}
                    >
                      {formatNumber(overdue)}
                    </SidebarMenuBadge>
                  ) : null}
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
};
