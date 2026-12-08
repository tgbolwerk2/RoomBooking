import type { AddressInput } from "./api";

/** Deliberately loose: one @, something either side, a dot in the domain. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const DIGIT = /\d/gu;
const MIN_PHONE_DIGITS = 3;
const URL_SCHEME = /^[a-z][a-z\d+.-]*:\/\//iu;
const HAS_SPACE = /\s/u;

export const validateEmail = (address: string): string | undefined => {
  const trimmed = address.trim();
  if (!trimmed) {
    return "Enter an email address.";
  }
  return EMAIL.test(trimmed)
    ? undefined
    : "Enter an address like name@example.com.";
};

/** Any formatting goes, extensions included; it just needs to be a number. */
export const validatePhone = (number: string): string | undefined => {
  const trimmed = number.trim();
  if (!trimmed) {
    return "Enter a phone number.";
  }
  const digits = trimmed.match(DIGIT)?.length ?? 0;
  return digits >= MIN_PHONE_DIGITS
    ? undefined
    : "A phone number needs at least three digits.";
};

/** An address needs something to post to, not every line. */
export const validateAddress = (values: AddressInput): string | undefined => {
  const parts = [
    values["Address Line 1"],
    values["Address Line 2"],
    values.City,
    values["Postal Code"],
    values.Country,
  ];
  return parts.some((part) => String(part).trim())
    ? undefined
    : "Enter at least a street, city, postal code or country.";
};

/** Blank is fine; anything else must be one word, such as `northwind.com`. */
export const validateWebsite = (website: string): string | undefined =>
  HAS_SPACE.test(website.trim())
    ? "A website address can’t contain spaces."
    : undefined;

/** A link target for a website typed with or without its scheme. */
export const websiteHref = (website: string): string => {
  const trimmed = website.trim();
  return URL_SCHEME.test(trimmed) ? trimmed : `https://${trimmed}`;
};

/** A website without its scheme or trailing slash, for display. */
export const websiteLabel = (website: string): string =>
  website.trim().replace(URL_SCHEME, "").replace(/\/$/u, "");

/** An address's lines once trimmed, in the order a layout arranges them. */
interface AddressParts {
  line1: string;
  line2: string;
  city: string;
  state: string;
  postal: string;
  country: string;
}

/**
 * The parts that are there, joined. A part that repeats the one before it is
 * dropped, so 上海市 as both province and city appears once.
 */
const joined = (separator: string, ...parts: string[]) =>
  parts
    .filter((part, index) => part && part !== parts[index - 1])
    .join(separator);

/**
 * How each language lays an address out, as the lines you would write on an
 * envelope. `locale.addressFormat` names one; the stored fields stay the same.
 */
const ADDRESS_LAYOUTS = {
  /** Brazil: `São Paulo – SP`, then `01310-200`. */
  "city-dash-state": (a: AddressParts) => [
    a.line1,
    a.line2,
    joined(" – ", a.city, a.state),
    a.postal,
    a.country,
  ],
  /** The US: `Boston, MA 02110`. */
  "city-state-postal": (a: AddressParts) => [
    a.line1,
    a.line2,
    joined(", ", a.city, joined(" ", a.state, a.postal)),
    a.country,
  ],
  /** Most of Europe: `20095 Hamburg`, with no region on the envelope. */
  "postal-city": (a: AddressParts) => [
    a.line1,
    a.line2,
    joined(" ", a.postal, a.city),
    a.country,
  ],
  /** Japan: 〒 and the postal code, then prefecture down to street, unspaced. */
  "postal-mark-region-first": (a: AddressParts) => [
    a.postal ? `〒${a.postal}` : "",
    joined("", a.state, a.city, a.line1),
    a.line2,
    a.country,
  ],
  /** China: province down to street, unspaced, the postal code after. */
  "region-first": (a: AddressParts) => [
    joined("", a.state, a.city, a.line1),
    a.line2,
    a.postal,
    a.country,
  ],
  /** Korea: province down to street, spaced, the postal code after. */
  "region-first-spaced": (a: AddressParts) => [
    joined(" ", a.state, a.city, a.line1),
    a.line2,
    a.postal,
    a.country,
  ],
} as const;

/** The address as the lines you would write on an envelope, in `format`. */
export const addressLines = (
  values: AddressInput,
  format: keyof typeof ADDRESS_LAYOUTS = "city-state-postal"
): string[] =>
  ADDRESS_LAYOUTS[format]({
    city: values.City.trim(),
    country: values.Country.trim(),
    line1: values["Address Line 1"].trim(),
    line2: values["Address Line 2"].trim(),
    postal: String(values["Postal Code"]).trim(),
    state: values.State.trim(),
  }).filter(Boolean);

/** A tel: link that keeps only what a dialer understands. */
export const telHref = (number: string): string =>
  `tel:${number.replaceAll(/[^\d+]/gu, "")}`;
