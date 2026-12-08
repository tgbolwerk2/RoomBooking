import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Radix Select reserves "" for "no value", so "everything" needs its own. */
const ALL = "__all__";

/** Shows a value as FileMaker stores it. */
const asStored = (value: string) => value;

interface FilterSelectProps {
  label: string;
  /** What the unfiltered choice reads, e.g. "All categories". */
  allLabel: string;
  options: string[] | undefined;
  value: string | undefined;
  onChange: (value: string | undefined) => void;
  /** How a stored value reads, when it is not shown as stored. */
  optionLabel?: (value: string) => string;
}

export const FilterSelect = ({
  allLabel,
  label,
  onChange,
  optionLabel = asStored,
  options,
  value,
}: FilterSelectProps) => (
  <Select
    onValueChange={(next) => onChange(next === ALL ? undefined : next)}
    value={value ?? ALL}
  >
    <SelectTrigger aria-label={label} className="w-40">
      <SelectValue />
    </SelectTrigger>
    <SelectContent>
      <SelectGroup>
        <SelectItem value={ALL}>{allLabel}</SelectItem>
        {options?.map((option) => (
          <SelectItem key={option} value={option}>
            {optionLabel(option)}
          </SelectItem>
        ))}
      </SelectGroup>
    </SelectContent>
  </Select>
);
