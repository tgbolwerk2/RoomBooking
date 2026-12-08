import { Outlet } from "@tanstack/react-router";
import { PlusIcon, SearchIcon } from "lucide-react";
import { useCallback, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import {
  SidebarInset,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  CrmActionsProvider,
  useCrmActions,
} from "@/features/actions/crm-actions";
import { useNativeCommand } from "@/lib/native-commands";

import { AppSidebar } from "./app-sidebar";
import { CommandPalette, useCommandPaletteShortcut } from "./command-palette";
import { ThemeMenu } from "./theme-menu";

const isApple =
  typeof navigator !== "undefined" &&
  /Mac|iPhone|iPad/u.test(navigator.userAgent);

const QuickAdd = () => {
  const actions = useCrmActions();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="sm">
          <PlusIcon data-icon="inline-start" />
          New
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={() => actions.newContact()}>
            Contact
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => actions.newDeal()}>
            Deal
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => actions.logActivity()}>
            Logged activity
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => actions.logActivity({ done: false, type: "Task" })}
          >
            Follow-up
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const Header = () => {
  const [paletteOpen, setPaletteOpen] = useState(false);
  const togglePalette = useCallback(() => setPaletteOpen((open) => !open), []);
  useCommandPaletteShortcut(togglePalette);

  // FileMaker's View > Command Palette… (⌘K) and View > Toggle Sidebar (⌘B).
  // An open palette stays open and takes the focus back; a closed one is
  // focused by the dialog as it opens.
  const inputRef = useRef<HTMLInputElement>(null);
  const openPalette = useCallback(() => {
    setPaletteOpen(true);
    inputRef.current?.focus();
  }, []);
  useNativeCommand("palette.open", openPalette);
  const { toggleSidebar } = useSidebar();
  useNativeCommand("sidebar.toggle", toggleSidebar);

  return (
    <header className="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky top-0 z-10 flex h-14 shrink-0 items-center gap-2 border-b px-4 backdrop-blur">
      <SidebarTrigger className="-ml-1" />
      <Separator
        className="mr-2 data-[orientation=vertical]:h-4"
        orientation="vertical"
      />
      <Button
        className="text-muted-foreground w-full max-w-sm min-w-0 shrink justify-start font-normal"
        onClick={() => setPaletteOpen(true)}
        size="sm"
        variant="outline"
      >
        <SearchIcon data-icon="inline-start" />
        <span className="truncate">Search people, companies, deals…</span>
        <Kbd className="ml-auto hidden sm:inline-flex">
          {isApple ? "⌘" : "Ctrl"} K
        </Kbd>
      </Button>
      <div className="ml-auto flex items-center gap-1">
        <QuickAdd />
        <ThemeMenu />
      </div>
      <CommandPalette
        inputRef={inputRef}
        onOpenChange={setPaletteOpen}
        open={paletteOpen}
      />
    </header>
  );
};

export const AppShell = () => (
  <TooltipProvider delayDuration={300}>
    <CrmActionsProvider>
      <SidebarProvider>
        <AppSidebar />
        {/* min-w-0 lets wide content, such as the pipeline board, scroll
            inside the page instead of widening it. */}
        <SidebarInset className="min-w-0">
          <Header />
          <main className="mx-auto flex w-full max-w-7xl min-w-0 flex-1 flex-col gap-6 p-4 sm:p-6">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </CrmActionsProvider>
    <Toaster position="bottom-right" richColors />
  </TooltipProvider>
);
