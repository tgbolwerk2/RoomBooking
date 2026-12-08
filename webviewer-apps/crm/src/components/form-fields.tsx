import { useId } from "react";
import type { ReactNode } from "react";

import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  description?: ReactNode;
  required?: boolean;
  autoFocus?: boolean;
  type?: "date" | "email" | "tel" | "text" | "url";
  inputMode?: "decimal" | "email" | "numeric" | "tel" | "url";
  placeholder?: string;
  /** The id of a `<datalist>` of suggestions. */
  list?: string;
  className?: string;
}

export const TextField = ({
  autoFocus,
  className,
  description,
  error,
  inputMode,
  label,
  list,
  onChange,
  placeholder,
  required,
  type = "text",
  value,
}: TextFieldProps) => {
  const id = useId();
  return (
    <Field className={className} data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>
        {label}
        {required ? <span className="text-muted-foreground">*</span> : null}
      </FieldLabel>
      <Input
        aria-invalid={error ? true : undefined}
        aria-required={required}
        autoComplete="off"
        // oxlint-disable-next-line jsx-a11y/no-autofocus -- first field of a form the user just opened
        autoFocus={autoFocus}
        id={id}
        inputMode={inputMode}
        list={list}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        type={type}
        value={value}
      />
      {description && !error ? (
        <FieldDescription>{description}</FieldDescription>
      ) : null}
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
};

export const TextAreaField = ({
  label,
  onChange,
  placeholder,
  rows = 3,
  value,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  rows?: number;
}) => {
  const id = useId();
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Textarea
        id={id}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={rows}
        value={value}
      />
    </Field>
  );
};

/** Radix Select reserves "" for "no value", so "none" needs its own. */
const NONE = "__none__";

interface ChoiceSelectProps {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
  /** Offer a blank choice with this label, for optional fields. */
  noneLabel?: string;
  /** Hide the visible label; it stays the control's accessible name. */
  hideLabel?: boolean;
  className?: string;
  triggerClassName?: string;
  error?: string;
  /** How a stored value reads, when it is not shown as stored. */
  optionLabel?: (value: string) => string;
}

/** Shows a value as FileMaker stores it. */
const asStored = (value: string) => value;

/** A select over a FileMaker value list's items. */
export const ChoiceSelect = ({
  className,
  error,
  hideLabel,
  label,
  noneLabel,
  onChange,
  optionLabel = asStored,
  options,
  triggerClassName,
  value,
}: ChoiceSelectProps) => {
  const id = useId();
  return (
    <Field className={className} data-invalid={error ? true : undefined}>
      <FieldLabel className={hideLabel ? "sr-only" : undefined} htmlFor={id}>
        {label}
      </FieldLabel>
      <Select
        onValueChange={(next) => onChange(next === NONE ? "" : next)}
        value={value || (noneLabel ? NONE : "")}
      >
        <SelectTrigger
          aria-invalid={error ? true : undefined}
          className={triggerClassName ?? "w-full"}
          id={id}
        >
          <SelectValue placeholder="Choose…" />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {noneLabel ? (
              <SelectItem value={NONE}>{noneLabel}</SelectItem>
            ) : null}
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {optionLabel(option)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {error ? <FieldError>{error}</FieldError> : null}
    </Field>
  );
};

export const Suggestions = ({
  id,
  options,
}: {
  id: string;
  options?: string[];
}) => (
  <datalist id={id}>
    {options?.map((option) => (
      <option key={option} value={option}>
        {option}
      </option>
    ))}
  </datalist>
);
