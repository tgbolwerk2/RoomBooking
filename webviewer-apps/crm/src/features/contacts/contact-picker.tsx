// The trigger follows the WAI-ARIA select-only combobox pattern: a button that
// opens a searchable listbox, which no native element provides.
// oxlint-disable jsx-a11y/prefer-tag-over-role
import { CheckIcon, ChevronsUpDownIcon } from "lucide-react";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";

import { useContactSearch } from "./api";
import { ContactAvatar } from "./contact-avatar";
import { contactName } from "./contact-name";
import type { ContactItem } from "./types";

interface ContactPickerProps {
  id?: string;
  /** The chosen contact's `PrimaryKey` and name, as a deal or activity holds them. */
  value?: { key: string; label: string };
  onChange: (contact: ContactItem) => void;
  invalid?: boolean;
}

/** Choose a contact by name, company, email or phone. */
export const ContactPicker = ({
  id,
  invalid,
  onChange,
  value,
}: ContactPickerProps) => {
  const [open, setOpen] = useState(false);
  const listId = useId();
  const [search, setSearch] = useState("");
  const debounced = useDebouncedValue(search);
  // Contacts are in memory, so the search answers as you type.
  const results = useContactSearch(open ? debounced : "");

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button
          aria-controls={listId}
          aria-expanded={open}
          aria-invalid={invalid}
          className="w-full justify-between font-normal"
          id={id}
          role="combobox"
          variant="outline"
        >
          <span
            className={cn("truncate", !value?.key && "text-muted-foreground")}
          >
            {value?.key ? value.label : "Choose a contact…"}
          </span>
          <ChevronsUpDownIcon data-icon="inline-end" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) p-0"
        id={listId}
      >
        <Command shouldFilter={false}>
          <CommandInput
            onValueChange={setSearch}
            placeholder="Search contacts…"
            value={search}
          />
          <CommandList>
            <CommandEmpty>No contacts found.</CommandEmpty>
            <CommandGroup>
              {results.map((contact) => (
                <CommandItem
                  key={contact.recordId}
                  onSelect={() => {
                    onChange(contact);
                    setOpen(false);
                  }}
                  value={contact.recordId}
                >
                  <CheckIcon
                    className={cn(
                      value?.key !== contact.PrimaryKey && "opacity-0"
                    )}
                  />
                  <ContactAvatar contact={contact} size="sm" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{contactName(contact)}</span>
                    {contact.Company ? (
                      <span className="text-muted-foreground truncate text-xs">
                        {contact.Company}
                      </span>
                    ) : null}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
};
