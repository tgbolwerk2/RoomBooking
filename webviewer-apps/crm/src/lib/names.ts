/**
 * How a language orders a person's two names: "given-family" (Ada Lovelace)
 * or "family-given" (田中 健一), and what goes between them.
 */
export interface NameStyle {
  order: keyof typeof NAME_ORDERS;
  separator: string;
}

/** Each order takes the given name then the family name, text or query field. */
const NAME_ORDERS = {
  "family-given": <T>(given: T, family: T): [T, T] => [family, given],
  "given-family": <T>(given: T, family: T): [T, T] => [given, family],
} as const;

/** This language's name style, from `locale`. */
export const NAME_STYLE: NameStyle = {
  order: "given-family",
  separator: " ",
};

/** Given and family name, in the order the language writes them. */
export const inNameOrder = <T>(
  given: T,
  family: T,
  style: NameStyle = NAME_STYLE
): [T, T] => NAME_ORDERS[style.order](given, family);

/** Given and family name, trimmed, ordered and joined; "" when both are blank. */
export const fullName = (
  given = "",
  family = "",
  style: NameStyle = NAME_STYLE
): string =>
  inNameOrder(given.trim(), family.trim(), style)
    .filter(Boolean)
    .join(style.separator);

/**
 * Up to two letters for an avatar, in name order. Latin initials are
 * capitalized; a script without case keeps the first character of each name.
 */
export const nameInitials = (
  given = "",
  family = "",
  style: NameStyle = NAME_STYLE
): string =>
  inNameOrder(given.trim(), family.trim(), style)
    .map((name) => name.charAt(0))
    .join("")
    .toLocaleUpperCase("en-US");
