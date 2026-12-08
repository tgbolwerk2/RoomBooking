import type * as Library from "@testing-library/react";

// Translations and Intl formatters use no-break spaces, so "665,00 €" and
// "7 días" stay on one line. Testing Library turns those into plain spaces in
// the page's text but not in the text a test expects, so a string read from
// strings.ts would never match. Text queries compare both sides with plain
// spaces. Role queries are left alone: accessible names keep no-break spaces.
const NO_BREAK = /[\u00A0\u202F]/gu;
const TEXT_QUERY =
  /^(?:find|get|query)(?:All)?By(?:AltText|DisplayValue|LabelText|PlaceholderText|Text|Title)$/u;

type Query = (matcher: unknown, ...rest: unknown[]) => unknown;

const plain = (matcher: unknown) =>
  typeof matcher === "string" ? matcher.replaceAll(NO_BREAK, " ") : matcher;

const wrap = <T extends object>(queries: T): T => {
  const wrapped: Record<string, unknown> = {
    ...(queries as Record<string, unknown>),
  };
  for (const [name, query] of Object.entries(queries)) {
    if (TEXT_QUERY.test(name) && typeof query === "function") {
      wrapped[name] = (matcher: unknown, ...rest: unknown[]) =>
        (query as Query)(plain(matcher), ...rest);
    }
  }
  return wrapped as T;
};

/** `screen` and `within` whose text queries ignore no-break spaces. */
export const plainSpaceQueries = (library: typeof Library) => ({
  screen: wrap(library.screen),
  within: ((element: HTMLElement) =>
    wrap(library.within(element))) as unknown as typeof library.within,
});
