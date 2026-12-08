import type { TDeal } from "@/config/schemas/filemaker/Deal";
import { contactName } from "@/features/contacts/contact-name";
import { fileMakerDateToIso, isoToFileMakerDate } from "@/lib/filemaker";

import type { DealInput } from "./api";

export interface DealFormValues {
  name: string;
  contactKey: string;
  /** The contact's name, shown on the picker. */
  contactLabel: string;
  stage: string;
  amount: string;
  /** `YYYY-MM-DD`, from `<input type="date">`. */
  expectedClose: string;
  notes: string;
}

export type DealFormErrors = Partial<Record<keyof DealFormValues, string>>;

const AMOUNT = /^\d+(?:\.\d{1,2})?$/u;

/** A character as a regular expression matches it literally. */
const literal = (text: string) =>
  text.replaceAll(/[$()*+.?[\\\]^{|}-]/gu, "\\$&");

/**
 * How a language writes money, read from its own number format: the decimal
 * mark, what to drop (spaces, currency signs, the currency as written, such as
 * kr or R$), and the thousands separator, only where three digits follow it,
 * so "12.500" is 12500 in German while "12.50" stays a decimal.
 */
const amountFormat = (tag: string, currency: string) => {
  const parts: Partial<Record<string, string>> = Object.fromEntries(
    new Intl.NumberFormat(tag, { currency, style: "currency" })
      .formatToParts(12_345.6)
      .map((part) => [part.type, part.value])
  );
  return {
    decimal: parts.decimal ?? ".",
    grouping: new RegExp(
      `${literal(parts.group ?? ",")}(?=\\d{3}(?!\\d))`,
      "gu"
    ),
    noise: new RegExp(`[\\s\\p{Sc}]|${literal(parts.currency ?? "$")}`, "gu"),
  };
};

const APP_AMOUNTS = amountFormat("en-US", "USD");

/**
 * "$12,500" and "12500" are the same amount in English; "12.500,00 €" and
 * "12 500,00" are 12,500 where the language writes a decimal comma. Anything
 * else, such as a minus sign or a third decimal place, is not an amount.
 */
export const parseAmount = (
  text: string,
  language?: { tag: string; currency: string }
): number | undefined => {
  const format = language
    ? amountFormat(language.tag, language.currency)
    : APP_AMOUNTS;
  const cleaned = text
    .replaceAll(format.noise, "")
    .replaceAll(format.grouping, "")
    .replace(format.decimal, ".");
  return AMOUNT.test(cleaned) ? Number(cleaned) : undefined;
};

export const toFormValues = (
  deal?: TDeal,
  prefill: Partial<DealFormValues> = {}
): DealFormValues => ({
  amount: deal ? String(deal.Amount ?? "") : "",
  contactKey: deal?.ID_Contact ?? "",
  contactLabel: deal
    ? contactName({
        Company: deal["Contacts::Company"],
        "First Name": deal["Contacts::First Name"],
        "Last Name": deal["Contacts::Last Name"],
      })
    : "",
  expectedClose: fileMakerDateToIso(deal?.Date_ExpectedClose),
  name: deal?.Name ?? "",
  notes: deal?.Notes ?? "",
  stage: deal?.Stage || "Lead",
  ...prefill,
});

export const validateDealForm = (values: DealFormValues): DealFormErrors => {
  const errors: DealFormErrors = {};
  if (!values.name.trim()) {
    errors.name = "Name the deal, e.g. “Annual renewal”.";
  }
  if (!values.contactKey) {
    errors.contactKey = "Choose who the deal is with.";
  }
  if (!values.stage) {
    errors.stage = "Choose a stage.";
  }
  if (values.amount.trim() && parseAmount(values.amount) === undefined) {
    errors.amount = "Enter an amount like 12500 or 12,500.00.";
  }
  return errors;
};

export const toDealInput = (values: DealFormValues): DealInput => ({
  Amount: parseAmount(values.amount) ?? "",
  Date_ExpectedClose: isoToFileMakerDate(values.expectedClose),
  ID_Contact: values.contactKey,
  Name: values.name.trim(),
  Notes: values.notes.trim(),
  Stage: values.stage,
});
