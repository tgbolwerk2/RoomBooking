import { useNavigate } from "@tanstack/react-router";
import {
  Building2Icon,
  CalendarPlusIcon,
  HandCoinsIcon,
  MessageSquarePlusIcon,
  UserPlusIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { Ref } from "react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCrmActions } from "@/features/actions/crm-actions";
import { useCompanies } from "@/features/companies/api";
import { useContactSearch } from "@/features/contacts/api";
import { ContactAvatar } from "@/features/contacts/contact-avatar";
import { contactName } from "@/features/contacts/contact-name";
import { useDealSearch } from "@/features/deals/api";
import { stageLabel } from "@/features/deals/stages";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { toNumber } from "@/lib/filemaker";
import { formatCurrency } from "@/lib/format";

import { NAV_ITEMS } from "./nav-items";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

interface CommandPaletteProps {
  inputRef?: Ref<HTMLInputElement>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const COMPANY_RESULTS = 4;

/** ⌘K or Ctrl+K: jump to a person, company, deal or page, or start a task. */
export const useCommandPaletteShortcut = (onToggle: () => void) => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        onToggle();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onToggle]);
};

export const CommandPalette = ({
  inputRef,
  onOpenChange,
  open,
}: CommandPaletteProps) => {
  const navigate = useNavigate();
  const actions = useCrmActions();
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search.trim());
  // People, deals and companies are all in memory (eager collections), so the
  // palette answers as you type and asks FileMaker for nothing.
  const query = open ? debounced : "";
  const contacts = useContactSearch(query, 6);
  const deals = useDealSearch(query, 4);
  const companies = useCompanies();

  const run = (task: () => void) => {
    onOpenChange(false);
    setSearch("");
    task();
  };

  const term = search.trim().toLowerCase();
  const matches = (label: string) =>
    !term || label.toLowerCase().includes(term);

  const tasks = [
    {
      icon: UserPlusIcon,
      label: "New contact",
      run: () => actions.newContact(),
    },
    {
      icon: HandCoinsIcon,
      label: "New deal",
      run: () => actions.newDeal(),
    },
    {
      icon: MessageSquarePlusIcon,
      label: "Log a call, email or meeting",
      run: () => actions.logActivity(),
    },
    {
      icon: CalendarPlusIcon,
      label: "Plan a follow-up",
      run: () => actions.logActivity({ done: false, type: "Task" }),
    },
  ].filter((task) => matches(task.label));
  const pages = NAV_ITEMS.filter((item) => matches(item.title));
  const contactResults = query ? contacts : [];
  const dealResults = query ? deals : [];
  const companyResults = term
    ? (companies.data ?? [])
        .filter((company) => company.name.toLowerCase().includes(term))
        .slice(0, COMPANY_RESULTS)
    : [];

  return (
    <Dialog
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setSearch("");
        }
      }}
      open={open}
    >
      <DialogContent className="overflow-hidden p-0" showCloseButton={false}>
        <DialogHeader className="sr-only">
          <DialogTitle>Command palette</DialogTitle>
          <DialogDescription>
            Search for a person, company, deal or page, or start a task.
          </DialogDescription>
        </DialogHeader>
        {/* People and deals are searched in FileMaker, so cmdk must not filter again. */}
        <Command
          className="[&_[cmdk-group-heading]]:text-muted-foreground **:data-[slot=command-input-wrapper]:h-12 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group]]:px-2 [&_[cmdk-input]]:h-12 [&_[cmdk-item]]:px-2 [&_[cmdk-item]]:py-2.5"
          shouldFilter={false}
        >
          <CommandInput
            onValueChange={setSearch}
            ref={inputRef}
            placeholder="Search people, companies, deals and pages…"
            value={search}
          />
          <CommandList>
            <CommandEmpty>No results.</CommandEmpty>
            {contactResults.length > 0 ? (
              <CommandGroup heading="People">
                {contactResults.map((contact) => (
                  <CommandItem
                    key={contact.recordId}
                    onSelect={() =>
                      run(() =>
                        navigate({
                          params: { recordId: contact.recordId },
                          to: "/contacts/$recordId",
                        })
                      )
                    }
                    value={`contact-${contact.recordId}`}
                  >
                    <ContactAvatar contact={contact} size="sm" />
                    <span className="truncate">{contactName(contact)}</span>
                    <span className="text-muted-foreground ml-auto truncate text-xs">
                      {contact.Company || contact["Email Addresses::Address"]}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {companyResults.length > 0 ? (
              <CommandGroup heading="Companies">
                {companyResults.map((company) => (
                  <CommandItem
                    key={company.name}
                    onSelect={() =>
                      run(() =>
                        navigate({
                          params: { company: company.name },
                          to: "/companies/$company",
                        })
                      )
                    }
                    value={`company-${company.name}`}
                  >
                    <Building2Icon />
                    <span className="truncate">{company.name}</span>
                    <span className="text-muted-foreground ml-auto text-xs">
                      {count(company.contacts, "contact", "contacts")}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {dealResults.length > 0 ? (
              <CommandGroup heading="Deals">
                {dealResults.map((deal) => (
                  <CommandItem
                    key={deal.recordId}
                    onSelect={() => run(() => actions.editDeal(deal))}
                    value={`deal-${deal.recordId}`}
                  >
                    <HandCoinsIcon />
                    <span className="truncate">{deal.Name}</span>
                    <span className="text-muted-foreground ml-auto text-xs tabular-nums">
                      {stageLabel(deal.Stage)}
                      {" · "}
                      {formatCurrency(toNumber(deal.Amount))}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {contactResults.length +
              companyResults.length +
              dealResults.length >
            0 ? (
              <CommandSeparator />
            ) : null}
            {tasks.length > 0 ? (
              <CommandGroup heading="Tasks">
                {tasks.map((task) => (
                  <CommandItem
                    key={task.label}
                    onSelect={() => run(task.run)}
                    value={task.label}
                  >
                    <task.icon />
                    {task.label}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
            {pages.length > 0 ? (
              <CommandGroup heading="Go to">
                {pages.map((item) => (
                  <CommandItem
                    key={item.to}
                    onSelect={() => run(() => navigate({ to: item.to }))}
                    value={`page-${item.title}`}
                  >
                    <item.icon />
                    {item.title}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  );
};
