import type { IR } from "@tanstack/react-db";

import { escapeFindText, isoToFileMakerDate } from "@/lib/filemaker";

/**
 * Turns a live query's `where` into FileMaker find requests.
 *
 * TanStack DB hands an on-demand collection the predicate it needs rows for.
 * A FileMaker find is OR'd requests of AND'd field criteria, so the predicate
 * is first expanded into that shape (disjunctive normal form): a list of terms,
 * each a set of comparisons on fields. Each term becomes one find request.
 *
 * Only what both sides evaluate the same way is accepted: `and`, `or`, `eq`,
 * `lt`, `lte`, `gt`, `gte`, `inArray` and `ilike`. Anything else throws, so a
 * query FileMaker cannot answer fails loudly rather than loading the wrong rows.
 */

export type Comparison =
  | { op: "eq" | "gt" | "gte" | "lt" | "lte"; value: unknown }
  | { op: "ilike"; value: string };

/** One AND'd group: field name → its comparisons. */
export type Term = Map<string, Comparison[]>;

const MAX_REQUESTS = 40;

const COMPARISONS = new Set(["eq", "gt", "gte", "lt", "lte", "ilike"]);

const fieldOf = (expression: IR.BasicExpression): string => {
  if (expression.type !== "ref") {
    throw new Error("FileMaker finds compare a field with a value.");
  }
  // A ref is [alias, field] in a query, or [field] once pushed to a source.
  return String(expression.path.at(-1));
};

const valueOf = (expression: IR.BasicExpression): unknown => {
  if (expression.type !== "val") {
    throw new Error("FileMaker finds compare a field with a value.");
  }
  return expression.value;
};

const single = (field: string, comparison: Comparison): Term[] => [
  new Map([[field, [comparison]]]),
];

/** The AND of two lists of terms: every pairing, merged. */
const product = (left: Term[], right: Term[]): Term[] =>
  left.flatMap((a) =>
    right.map((b) => {
      const merged: Term = new Map(a);
      for (const [field, comparisons] of b) {
        merged.set(field, [...(merged.get(field) ?? []), ...comparisons]);
      }
      return merged;
    })
  );

export const toTerms = (expression: IR.BasicExpression | undefined): Term[] => {
  if (!expression) {
    return [new Map()];
  }
  if (expression.type !== "func") {
    throw new Error(`FileMaker cannot find on a bare ${expression.type}.`);
  }
  const [first, second] = expression.args;
  if (expression.name === "and") {
    let terms: Term[] = [new Map()];
    for (const arg of expression.args) {
      terms = product(terms, toTerms(arg));
    }
    return terms;
  }
  if (expression.name === "or") {
    return expression.args.flatMap((arg) => toTerms(arg));
  }
  // The IR names `inArray()` `in`.
  if (
    (expression.name === "in" || expression.name === "inArray") &&
    first &&
    second
  ) {
    const values = valueOf(second);
    if (!Array.isArray(values)) {
      throw new TypeError("inArray needs a list of values.");
    }
    return values.flatMap((value) =>
      single(fieldOf(first), { op: "eq", value })
    );
  }
  if (COMPARISONS.has(expression.name) && first && second) {
    return single(fieldOf(first), {
      op: expression.name,
      value: valueOf(second),
    } as Comparison);
  }
  throw new Error(`FileMaker finds cannot express ${expression.name}().`);
};

/**
 * A field the app derives from a FileMaker one, so that it sorts and compares:
 * the ISO twin of a date. Finds go to the FileMaker field, with the value put
 * back in FileMaker's `MM/DD/YYYY` form.
 */
export interface FieldMapping {
  field: string;
  toFileMaker: (value: unknown) => string;
}

const LIKE_WILDCARD = /%/gu;

/** An `ilike` pattern as a FileMaker find: `%` is `*`, the rest is literal. */
export const likeToFind = (pattern: string): string =>
  pattern
    .split(LIKE_WILDCARD)
    .map((part) => escapeFindText(part))
    .join("*");

const literal = (value: unknown, mapping?: FieldMapping) => {
  if (mapping) {
    return mapping.toFileMaker(value);
  }
  return typeof value === "string" ? escapeFindText(value) : String(value);
};

const OPERATOR: Record<string, string> = {
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
};

/** One field's comparisons as one FileMaker criterion. */
const criterion = (all: Comparison[], mapping?: FieldMapping): string => {
  // `field > ""` is "has a value". A FileMaker comparison never matches an
  // empty field anyway, so beside another comparison it adds nothing, and on
  // its own it is FileMaker's `*`.
  const hasValue = (item: Comparison) => item.op === "gt" && item.value === "";
  const comparisons = all.some((item) => !hasValue(item))
    ? all.filter((item) => !hasValue(item))
    : all;
  if (comparisons.length === 1 && comparisons[0] && hasValue(comparisons[0])) {
    return "*";
  }
  const low = comparisons.find((item) => item.op === "gte");
  const high = comparisons.find((item) => item.op === "lte");
  if (comparisons.length === 2 && low && high) {
    return `${literal(low.value, mapping)}...${literal(high.value, mapping)}`;
  }
  if (comparisons.length !== 1) {
    throw new Error(
      "FileMaker finds take one criterion per field, or a range."
    );
  }
  const [only] = comparisons as [Comparison];
  if (only.op === "ilike") {
    return likeToFind(only.value);
  }
  if (only.op === "eq") {
    // An empty value is FileMaker's "=", which finds an empty field.
    if (only.value === "" || only.value === null || only.value === undefined) {
      return "=";
    }
    return typeof only.value === "string" && !mapping
      ? `==${escapeFindText(only.value)}`
      : literal(only.value, mapping);
  }
  return `${OPERATOR[only.op]}${literal(only.value, mapping)}`;
};

/**
 * The FileMaker find requests for a predicate. `mappings` sends derived
 * fields to the FileMaker field they come from.
 */
export const toFindRequests = (
  expression: IR.BasicExpression | undefined,
  mappings: Record<string, FieldMapping> = {}
): Record<string, string>[] => {
  const terms = toTerms(expression);
  if (terms.length > MAX_REQUESTS) {
    throw new Error(
      `That search needs ${terms.length} FileMaker find requests; narrow it.`
    );
  }
  return terms.map((term) =>
    Object.fromEntries(
      [...term].map(([field, comparisons]) => {
        const mapping = mappings[field];
        return [mapping?.field ?? field, criterion(comparisons, mapping)];
      })
    )
  );
};

/** A date field's ISO twin, found on the FileMaker date. */
export const isoDateMapping = (field: string): FieldMapping => ({
  field,
  toFileMaker: (value) => {
    const text = String(value ?? "");
    return text ? isoToFileMakerDate(text) : "=";
  },
});

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/gu;

/** An `ilike` pattern as a case-insensitive whole-value regular expression. */
const likePattern = (pattern: string) =>
  new RegExp(
    `^${pattern
      .split(LIKE_WILDCARD)
      .map((part) => part.replaceAll(REGEX_SPECIAL, String.raw`\$&`))
      .join(".*")}$`,
    "isu"
  );

const holds = (value: unknown, comparison: Comparison): boolean => {
  switch (comparison.op) {
    case "eq": {
      return value === comparison.value;
    }
    case "ilike": {
      return likePattern(comparison.value).test(String(value ?? ""));
    }
    default: {
      const [left, right] = [value, comparison.value] as [never, never];
      if (comparison.op === "gt") {
        return left > right;
      }
      if (comparison.op === "gte") {
        return left >= right;
      }
      if (comparison.op === "lt") {
        return left < right;
      }
      return left <= right;
    }
  }
};

/**
 * Whether an item belongs in a subset: the same predicate the live query
 * applies, evaluated over the terms. Used to put a newly created record into
 * the cached subsets FileMaker would return it in.
 */
export const matchesTerms = (terms: Term[], item: object): boolean =>
  terms.some((term) =>
    [...term].every(([field, comparisons]) =>
      comparisons.every((comparison) =>
        holds((item as Record<string, unknown>)[field], comparison)
      )
    )
  );
