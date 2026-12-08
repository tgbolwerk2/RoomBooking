import { SearchIcon, XIcon } from "lucide-react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { cn } from "@/lib/utils";

interface SearchInputProps {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export const SearchInput = ({
  className,
  label,
  onChange,
  placeholder,
  value,
}: SearchInputProps) => (
  <InputGroup className={cn("lg:max-w-xs", className)}>
    <InputGroupAddon>
      <SearchIcon />
    </InputGroupAddon>
    <InputGroupInput
      aria-label={label}
      onChange={(event) => onChange(event.target.value)}
      placeholder={placeholder}
      value={value}
    />
    {value ? (
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          aria-label="Clear search"
          onClick={() => onChange("")}
          size="icon-xs"
        >
          <XIcon />
        </InputGroupButton>
      </InputGroupAddon>
    ) : null}
  </InputGroup>
);
