import { IR } from "@tanstack/react-db";
import { describe, expect, it } from "vitest";

import {
  isoDateMapping,
  likeToFind,
  matchesTerms,
  toFindRequests,
  toTerms,
} from "@/data/find-translation";
import type { DealItem } from "@/data/items";
import {
  toActivityInput,
  toFormValues as toActivityFormValues,
  validateActivityForm,
} from "@/features/activities/activity-form-values";
import { dueRange, historyStart } from "@/features/activities/api";
import {
  completion,
  defaultSubject,
  dueState,
  dueText,
  isDone,
} from "@/features/activities/rules";
import { sortCompanies } from "@/features/companies/api";
import type { CompanySummary } from "@/features/companies/api";
import {
  addressLines,
  telHref,
  validateAddress,
  validateEmail,
  validatePhone,
  validateWebsite,
  websiteHref,
  websiteLabel,
} from "@/features/contact-methods/rules";
import {
  containsPattern,
  nameParts,
  phonePattern,
} from "@/features/contacts/api";
import { tintIndex } from "@/features/contacts/contact-avatar";
import {
  toContactInput,
  toFormValues as toContactFormValues,
  toNewContactExtras,
  validateContactForm,
} from "@/features/contacts/contact-form-values";
import {
  contactInitials,
  contactName,
  contactRole,
} from "@/features/contacts/contact-name";
import {
  bucketConversations,
  dashboardDates,
  dealFigures,
  lastActivityFrom,
  parseOverview,
  quietContactKeys,
  weekStart,
  winRate,
} from "@/features/dashboard/api";
import {
  parseAmount,
  toDealInput,
  toFormValues as toDealFormValues,
  validateDealForm,
} from "@/features/deals/deal-form-values";
import {
  dealHealth,
  isOpenStage,
  nextStage,
  stageChange,
} from "@/features/deals/stages";
import { cleanItems } from "@/features/value-lists/api";
import {
  daysFromToday,
  formatDate,
  formatRelativeDate,
  formatRelativePhrase,
} from "@/lib/format";
import { fullName, NAME_STYLE, nameInitials } from "@/lib/names";
import { TODAY } from "@/test/crm-scenario";
import { readSampleData, sampleAnchor } from "@/test/mock-load-sample-data";

/** English amounts, whatever language the app runs in. */
const ENGLISH = { currency: "USD", tag: "en-US" };

const NOW = TODAY;

/** An open deal's health on the scenario's day. */
const at = (date: string, Stage = "Proposal") =>
  dealHealth({ Date_ExpectedClose: date, Stage }, NOW);

/** How a planned activity's due date reads on the scenario's day. */
const text = (date: string) => dueText({ Date_Activity: date, Done: 0 }, NOW);

describe("contact search", () => {
  it("finds a phone number however it was formatted", () => {
    expect(phonePattern("555 0101")).toBe("%5%5%5%0%1%0%1%");
    expect(phonePattern("(555) 0101")).toBe("%5%5%5%0%1%0%1%");
  });

  it("does not treat words or short numbers as phone numbers", () => {
    expect(phonePattern("ada")).toBeUndefined();
    expect(phonePattern("55")).toBeUndefined();
  });

  it("splits a full name into first and last name parts", () => {
    // The first word is the given name in English order and the family name
    // where the language writes the family name first.
    expect(nameParts("ada love lace")).toEqual(
      NAME_STYLE.order === "family-given"
        ? { first: "love lace", last: "ada" }
        : { first: "ada", last: "love lace" }
    );
    expect(nameParts("ada")).toBeUndefined();
  });

  it("searches for text anywhere in a field", () => {
    expect(containsPattern(" ada ")).toBe("%ada%");
  });
});

/** Live query predicates, as TanStack DB hands them to a collection. */
const field = (name: string) => new IR.PropRef(["activity", name]);
const value = (v: unknown) => new IR.Value(v);
const fn = (name: string, ...args: IR.BasicExpression[]) =>
  new IR.Func(name, args);
const mappings = { dateIso: isoDateMapping("Date_Activity") };

describe("FileMaker finds from live query predicates", () => {
  it("turns AND into one request and OR into several", () => {
    const where = fn(
      "and",
      fn("eq", field("Done"), value(0)),
      fn(
        "or",
        fn("ilike", field("Subject"), value("%ada%")),
        fn("ilike", field("Notes"), value("%ada%"))
      )
    );
    expect(toFindRequests(where)).toEqual([
      { Done: "0", Subject: "*ada*" },
      { Done: "0", Notes: "*ada*" },
    ]);
  });

  it("matches text whole, makes find operators literal, and sends dates in FileMaker's form", () => {
    expect(
      toFindRequests(
        fn(
          "and",
          fn("eq", field("Type"), value("A/B")),
          fn("lt", field("dateIso"), value("2026-10-05"))
        ),
        mappings
      )
    ).toEqual([{ Date_Activity: "<10/05/2026", Type: String.raw`==A\/B` }]);
  });

  it("turns a date range into FileMaker's range, and 'has a date' into *", () => {
    expect(
      toFindRequests(
        fn(
          "and",
          fn("gte", field("dateIso"), value("2026-10-05")),
          fn("lte", field("dateIso"), value("2026-10-11"))
        ),
        mappings
      )
    ).toEqual([{ Date_Activity: "10/05/2026...10/11/2026" }]);
    expect(
      toFindRequests(fn("gt", field("dateIso"), value("")), mappings)
    ).toEqual([{ Date_Activity: "*" }]);
    expect(
      toFindRequests(
        fn(
          "and",
          fn("gt", field("dateIso"), value("")),
          fn("lt", field("dateIso"), value("2026-10-05"))
        ),
        mappings
      )
    ).toEqual([{ Date_Activity: "<10/05/2026" }]);
  });

  it("finds a list of keys as one request each", () => {
    expect(
      toFindRequests(fn("in", field("ID"), value(["A-1", "A-2"])))
    ).toEqual([{ ID: "==A-1" }, { ID: "==A-2" }]);
  });

  it("refuses what FileMaker cannot find", () => {
    expect(() =>
      toFindRequests(fn("like", field("Subject"), value("x")))
    ).toThrow(/cannot express/u);
  });

  it("turns an ilike pattern into a FileMaker wildcard find", () => {
    expect(likeToFind("%5%5%")).toBe("*5*5*");
    expect(likeToFind("%a@b%")).toBe(String.raw`*a\@b*`);
  });

  it("decides which cached subsets a written row belongs in", () => {
    const terms = toTerms(
      fn(
        "and",
        fn("eq", field("Done"), value(0)),
        fn("ilike", field("Subject"), value("%chase%"))
      )
    );
    expect(
      matchesTerms(terms, { Done: 0, Subject: "Chase the proposal" })
    ).toBe(true);
    expect(
      matchesTerms(terms, { Done: 1, Subject: "Chase the proposal" })
    ).toBe(false);
    expect(matchesTerms(terms, { Done: 0, Subject: "Call" })).toBe(false);
  });
});
describe("contact names", () => {
  it("names a person by first and last name, else by company", () => {
    expect(contactName({ "First Name": "Ada", "Last Name": "Lovelace" })).toBe(
      fullName("Ada", "Lovelace")
    );
    expect(contactName({ Company: "Acme", "First Name": " " })).toBe("Acme");
    expect(contactName({})).toBe("Unnamed contact");
  });

  it("uses two initials, or the first letter of whatever names it", () => {
    expect(
      contactInitials({ "First Name": "ada", "Last Name": "lovelace" })
    ).toBe(nameInitials("ada", "lovelace"));
    expect(contactInitials({ Company: "acme" })).toBe("A");
  });

  it("describes the role with whichever half is known", () => {
    expect(contactRole({ Company: "Acme", "Job Title": "CTO" })).toBe(
      "CTO at Acme"
    );
    expect(contactRole({ Company: "Acme", "Job Title": "" })).toBe("Acme");
  });

  it("gives a contact the same avatar tint every time", () => {
    expect(tintIndex("C-1")).toBe(tintIndex("C-1"));
    expect(tintIndex("C-1")).toBeGreaterThanOrEqual(0);
    expect(tintIndex("C-1")).toBeLessThan(6);
  });
});

describe("contact form", () => {
  const values = toContactFormValues();

  it("starts a new contact as a lead with work email and mobile phone", () => {
    expect(values).toMatchObject({
      emailType: "Work",
      phoneType: "Mobile",
      status: "Lead",
    });
  });

  it("needs a name or a company, and nothing more", () => {
    expect(validateContactForm(values, true)).toEqual({
      firstName: "Enter a name, or at least a company.",
    });
    expect(validateContactForm({ ...values, company: "Acme" }, true)).toEqual(
      {}
    );
  });

  it("checks a new contact's first email and phone only when given", () => {
    const errors = validateContactForm(
      { ...values, email: "nope", firstName: "Ada", phone: "12" },
      true
    );
    expect(errors.email).toBe("Enter an address like name@example.com.");
    expect(errors.phone).toBe("A phone number needs at least three digits.");
  });

  it("trims what it saves, and only adds the extras that were filled in", () => {
    const filled = {
      ...values,
      email: " ada@example.com ",
      firstName: " Ada ",
    };
    expect(toContactInput(filled)["First Name"]).toBe("Ada");
    expect(toNewContactExtras(filled)).toEqual({
      email: {
        address: "ada@example.com",
        type: "Work",
      },
      phone: undefined,
    });
  });
});

describe("phones, emails and addresses", () => {
  it("accepts ordinary addresses and rejects malformed ones", () => {
    expect(validateEmail("ada@engines.example")).toBeUndefined();
    expect(validateEmail("ada@engines")).toBeDefined();
    expect(validateEmail(" ")).toBe("Enter an email address.");
  });

  it("accepts any phone formatting with three or more digits", () => {
    expect(validatePhone("+44 20 7946 0160 x12")).toBeUndefined();
    expect(validatePhone("ext 9")).toBeDefined();
  });

  it("needs something to post an address to", () => {
    const empty = {
      "Address Line 1": "",
      "Address Line 2": "",
      City: "",
      Country: "",
      "Postal Code": "",
      State: "",
      Type: "Work",
    };
    expect(validateAddress(empty)).toBeDefined();
    expect(validateAddress({ ...empty, City: "Leeds" })).toBeUndefined();
  });

  it("lays an address out as envelope lines, keeping postal codes as typed", () => {
    expect(
      addressLines(
        {
          "Address Line 1": "1 Main St",
          "Address Line 2": "",
          City: "Boston",
          Country: "United States",
          "Postal Code": "02110",
          State: "MA",
          Type: "Work",
        },
        "city-state-postal"
      )
    ).toEqual(["1 Main St", "Boston, MA 02110", "United States"]);
  });

  it("links websites and phone numbers the way a browser expects", () => {
    expect(websiteHref("acme.example")).toBe("https://acme.example");
    expect(websiteHref("http://acme.example")).toBe("http://acme.example");
    expect(websiteLabel("https://acme.example/")).toBe("acme.example");
    expect(validateWebsite("acme example")).toBeDefined();
    expect(telHref("(555) 010-0101")).toBe("tel:5550100101");
    expect(telHref("+44 20 7946")).toBe("tel:+44207946");
  });
});

describe("deal stages", () => {
  it("treats Won and Lost as closed, and anything else as open", () => {
    expect(isOpenStage("Proposal")).toBe(true);
    expect(isOpenStage("Something new")).toBe(true);
    expect(isOpenStage("Won")).toBe(false);
    expect(isOpenStage("Lost")).toBe(false);
  });

  it("stamps the close date when a deal is won or lost", () => {
    expect(stageChange("Won", "Negotiation", "10/05/2026")).toEqual({
      Date_Closed: "10/05/2026",
      Stage: "Won",
    });
    expect(stageChange("Lost", undefined, "10/05/2026")).toEqual({
      Date_Closed: "10/05/2026",
      Stage: "Lost",
    });
  });

  it("keeps the original close date when a closed deal is saved again", () => {
    expect(stageChange("Won", "Won", "10/05/2026")).toEqual({ Stage: "Won" });
  });

  it("clears the close date when a deal is reopened", () => {
    expect(stageChange("Proposal", "Lost", "10/05/2026")).toEqual({
      Date_Closed: "",
      Stage: "Proposal",
    });
    expect(stageChange("Proposal", "Lead", "10/05/2026")).toEqual({
      Stage: "Proposal",
    });
  });

  it("advances one stage at a time, ending in Won", () => {
    expect(nextStage("Lead")).toBe("Qualified");
    expect(nextStage("Negotiation")).toBe("Won");
    expect(nextStage("Won")).toBeUndefined();
  });

  it("flags open deals past or near their expected close", () => {
    expect(at("10/04/2026")).toBe("overdue");
    expect(at("10/05/2026")).toBe("closing-soon");
    expect(at("10/19/2026")).toBe("closing-soon");
    expect(at("10/20/2026")).toBe("on-track");
    expect(at("")).toBe("no-date");
    expect(at("10/04/2026", "Won")).toBe("closed");
  });
});

describe("deal form", () => {
  it("reads amounts with currency symbols and thousands separators", () => {
    // Typed the English way; locale-rules.test.ts covers every language.
    expect(parseAmount("$12,500.50", ENGLISH)).toBe(12_500.5);
    expect(parseAmount("12 500", ENGLISH)).toBe(12_500);
    expect(parseAmount("-5", ENGLISH)).toBeUndefined();
    expect(parseAmount("12.345", ENGLISH)).toBeUndefined();
  });

  it("needs a name and a contact, and a readable amount when given", () => {
    const values = toDealFormValues();
    expect(Object.keys(validateDealForm(values)).toSorted()).toEqual([
      "contactKey",
      "name",
    ]);
    expect(
      validateDealForm({
        ...values,
        amount: "lots",
        contactKey: "C-1",
        name: "Renewal",
      })
    ).toEqual({ amount: "Enter an amount like 12500 or 12,500.00." });
  });

  it("starts new deals at Lead, and converts dates for FileMaker", () => {
    const values = toDealFormValues(undefined, { contactKey: "C-1" });
    expect(values.stage).toBe("Lead");
    expect(
      toDealInput({
        ...values,
        amount: "1000",
        expectedClose: "2026-11-30",
        name: " Renewal ",
      })
    ).toMatchObject({
      Amount: 1000,
      Date_ExpectedClose: "11/30/2026",
      Name: "Renewal",
    });
  });

  it("sends an empty amount as empty, not zero", () => {
    expect(toDealInput(toDealFormValues()).Amount).toBe("");
  });
});

describe("activities", () => {
  it("reads FileMaker's Done flag, empty or not", () => {
    expect(isDone({ Done: 1 })).toBe(true);
    expect(isDone({ Done: "1" })).toBe(true);
    expect(isDone({ Done: "" })).toBe(false);
    expect(isDone({ Done: 0 })).toBe(false);
  });

  it("knows when a planned activity is due", () => {
    const due = (date: string) =>
      dueState({ Date_Activity: date, Done: 0 }, NOW);
    expect(due("10/04/2026")).toBe("overdue");
    expect(due("10/05/2026")).toBe("today");
    expect(due("10/11/2026")).toBe("this-week");
    expect(due("10/12/2026")).toBe("later");
    expect(due("")).toBe("no-date");
    expect(dueState({ Date_Activity: "10/01/2026", Done: 1 }, NOW)).toBe(
      "done"
    );
  });

  it("says when something is due in a phrase", () => {
    expect(text("10/03/2026")).toBe(`Overdue · 2 days ago`);
    expect(text("10/05/2026")).toBe("Due today");
    expect(text("10/06/2026")).toBe(`Due tomorrow`);
    expect(text("10/08/2026")).toBe(`Due in 3 days`);
    expect(text("10/20/2026")).toBe(`Due ${formatDate("10/20/2026")}`);
    expect(text("")).toBe("Someday");
  });

  it("fills in a subject for conversations, but never for a task", () => {
    expect(defaultSubject("Call", "Ada Lovelace")).toBe(
      "Call with Ada Lovelace"
    );
    expect(defaultSubject("Email", "Ada")).toBe("Email to Ada");
    expect(defaultSubject("Note", "Ada")).toBe("Note about Ada");
    expect(defaultSubject("Task", "Ada")).toBeUndefined();
  });

  it("stamps completion when done and clears it when reopened", () => {
    expect(completion(true, "10/05/2026")).toEqual({
      Date_Completed: "10/05/2026",
      Done: 1,
    });
    expect(completion(false, "10/05/2026")).toEqual({
      Date_Completed: "",
      Done: 0,
    });
  });

  it("logs a call by default and plans a task when asked", () => {
    expect(toActivityFormValues(undefined, {}, NOW)).toMatchObject({
      date: "2026-10-05",
      done: true,
      type: "Call",
    });
    expect(toActivityFormValues(undefined, { done: false }, NOW)).toMatchObject(
      { done: false, type: "Task" }
    );
  });

  it("refuses to log something that has not happened yet", () => {
    const values = toActivityFormValues(
      undefined,
      { contactKey: "C-1", contactLabel: "Ada", date: "2026-10-06" },
      NOW
    );
    expect(validateActivityForm(values, NOW)).toEqual({
      date: "That date hasn’t happened yet. Plan it instead?",
    });
    expect(validateActivityForm({ ...values, done: false }, NOW)).toEqual({});
  });

  it("needs a subject for a task, which has no default", () => {
    const values = toActivityFormValues(
      undefined,
      { contactKey: "C-1", done: false, type: "Task" },
      NOW
    );
    expect(validateActivityForm(values, NOW).subject).toBe(
      "Say what needs doing."
    );
  });

  it("saves the default subject when none was typed", () => {
    const values = toActivityFormValues(
      undefined,
      { contactKey: "C-1", contactLabel: "Ada Lovelace" },
      NOW
    );
    expect(toActivityInput(values)).toMatchObject({
      Date_Activity: "10/05/2026",
      Subject: "Call with Ada Lovelace",
      done: true,
    });
  });

  it("knows the date ranges the due filters mean", () => {
    expect(dueRange("overdue", NOW)).toEqual({ before: "2026-10-05" });
    expect(dueRange("today", NOW)).toEqual({
      from: "2026-10-05",
      to: "2026-10-05",
    });
    expect(dueRange("week", NOW)).toEqual({
      from: "2026-10-05",
      to: "2026-10-11",
    });
  });

  it("reaches history back whole months", () => {
    expect(historyStart(3, NOW)).toBe("2026-08-01");
    expect(historyStart(1, NOW)).toBe("2026-10-01");
  });
});

describe("companies", () => {
  it("sorts and searches, breaking ties by name", () => {
    const companies: CompanySummary[] = [
      { contacts: 1, name: "Beta", openDeals: 0, openValue: 10, wonValue: 0 },
      { contacts: 1, name: "Alpha", openDeals: 0, openValue: 10, wonValue: 0 },
      { contacts: 5, name: "Gamma", openDeals: 0, openValue: 99, wonValue: 0 },
    ];
    expect(
      sortCompanies(companies, "openValue", "desc").map(
        (company) => company.name
      )
    ).toEqual(["Gamma", "Alpha", "Beta"]);
    expect(
      sortCompanies(companies, "name", "asc", "ALP").map(
        (company) => company.name
      )
    ).toEqual(["Alpha"]);
  });
});

const dealItem = (overrides: Partial<DealItem>): DealItem =>
  ({
    Amount: 0,
    AmountWeighted_calc: 0,
    Stage: "Lead",
    closedIso: "",
    ...overrides,
  }) as DealItem;

describe("dashboard", () => {
  it("passes the script plain dates for today, this month and the windows", () => {
    expect(dashboardDates(NOW)).toEqual({
      // Twelve weeks of Mondays, this week included: back to July 20.
      conversationStart: "2026-07-20",
      monthStart: "2026-10-01",
      today: "2026-10-05",
      todayFm: "10/05/2026",
      winRateStart: "2026-07-07",
    });
  });

  it("reads each contact's last activity from the quiet-contacts rows", () => {
    expect(
      lastActivityFrom([
        ["deal", "C-1", "Ada", "Lovelace", "Engines", "1900-01-01"],
        ["last", "C-1", "", "", "", "2026-10-01"],
      ])
    ).toEqual(new Map([["C-1", "2026-10-01"]]));
  });

  it("works out the deal figures from the deals themselves", () => {
    const figures = dealFigures(
      [
        dealItem({ Amount: 1000, AmountWeighted_calc: 500, Stage: "Proposal" }),
        dealItem({ Amount: 2000, AmountWeighted_calc: 200, Stage: "Lead" }),
        dealItem({ Amount: 300, Stage: "Won", closedIso: "2026-10-02" }),
        dealItem({ Amount: 900, Stage: "Won", closedIso: "2026-09-02" }),
        dealItem({ Amount: 50, Stage: "Lost", closedIso: "2026-09-20" }),
      ],
      NOW
    );
    expect(figures).toMatchObject({
      openDeals: 2,
      openValue: 3000,
      weightedValue: 700,
      winRate: 2 / 3,
      wonThisMonth: 300,
      wonThisMonthCount: 1,
    });
    expect(figures.stages[0]).toEqual({ deals: 1, stage: "Lead", value: 2000 });
  });
  it("reads the figures back by tag, with missing parts as zero", () => {
    const overview = parseOverview([
      ["contacts", "", "18", "0", "0"],
      ["open", "", "4", "1000", "400"],
      ["closed", "Won", "3", "0", "0"],
      ["closed", "Lost", "1", "0", "0"],
      ["tasks", "", "5", "2", "0"],
      ["stage", "Proposal", "2", "600", "0"],
      ["stage", "Won", "3", "900", "0"],
    ]);
    expect(overview.summary).toEqual({
      contacts: 18,
      openDeals: 4,
      openTasks: 5,
      openValue: 1000,
      overdueTasks: 2,
      weightedValue: 400,
      winRate: 0.75,
      wonThisMonth: 0,
      wonThisMonthCount: 0,
    });
    expect(overview.stages).toEqual([
      { deals: 0, stage: "Lead", value: 0 },
      { deals: 0, stage: "Qualified", value: 0 },
      { deals: 2, stage: "Proposal", value: 600 },
      { deals: 0, stage: "Negotiation", value: 0 },
    ]);
  });

  it("has no win rate until something has closed", () => {
    expect(winRate(0, 0)).toBeUndefined();
    expect(winRate(1, 3)).toBe(0.25);
  });

  it("starts weeks on Monday", () => {
    // October 4, 2026 is a Sunday; it belongs to the week of September 28.
    expect(weekStart(new Date(2026, 9, 4)).getDate()).toBe(28);
    expect(weekStart(new Date(2026, 9, 5)).getDate()).toBe(5);
  });

  it("buckets each day's conversations into its week", () => {
    const weeks = bucketConversations(
      [
        ["2026-10-05", "Call", "2"],
        ["2026-10-04", "Email", "1"],
        ["2026-09-28", "Meeting", "1"],
        ["2026-10-05", "Note", "9"],
      ],
      2,
      NOW
    );
    expect(weeks).toEqual([
      { counts: { Call: 0, Email: 1, Meeting: 1 }, week: "2026-09-28" },
      { counts: { Call: 2, Email: 0, Meeting: 0 }, week: "2026-10-05" },
    ]);
  });

  it("finds contacts with open deals who have gone quiet, longest first", () => {
    const last = new Map([
      ["recent", "2026-10-01"],
      ["stale", "2026-08-01"],
      ["staler", "2026-07-01"],
    ]);
    expect(
      quietContactKeys(
        ["recent", "stale", "never", "staler"],
        last,
        "2026-09-14"
      )
    ).toEqual(["never", "staler", "stale"]);
  });
});

describe("value lists", () => {
  it("drops separators, blanks and repeats from a list", () => {
    expect(cleanItems(["Mr.", "-", " Ms. ", "", "Mr."])).toEqual([
      "Mr.",
      "Ms.",
    ]);
    expect(cleanItems("not a list")).toEqual([]);
  });
});

describe("dates in words", () => {
  it("counts whole calendar days either way", () => {
    expect(daysFromToday("10/04/2026", NOW)).toBe(-1);
    expect(daysFromToday("10/05/2026 23:59:00", NOW)).toBe(0);
    expect(daysFromToday("", NOW)).toBeUndefined();
  });

  it("uses words for this week and a date beyond it", () => {
    expect(formatRelativeDate("10/02/2026", NOW)).toBe("3 days ago");
    expect(formatRelativeDate("10/09/2026", NOW)).toBe("In 4 days");
    expect(formatRelativeDate("08/14/2026", NOW)).toBe(
      formatDate("08/14/2026")
    );
  });

  it("lowercases words for the middle of a sentence, never a date", () => {
    expect(formatRelativePhrase("10/04/2026", NOW)).toBe("yesterday");
    expect(formatRelativePhrase("08/14/2026", NOW)).toBe(
      formatDate("08/14/2026")
    );
  });

  it("pluralises counts", () => {
    expect("1 deal").not.toBe("2 deals");
    expect("1,200 activities").toContain((1200).toLocaleString("en-US"));
  });
});

describe("sample data", () => {
  // The sample the file loads: templates/crm/sample-data.json, which
  // `pnpm sample:push` writes into the file's persistent data.
  const sample = readSampleData();
  const tables = sample.tables.map(({ table }) => table);

  it("lists only the CRM's tables, parents first", () => {
    expect(tables).toEqual([
      "Contacts",
      "Phone Numbers",
      "Email Addresses",
      "Addresses",
      "Deal",
      "Activity",
    ]);
  });

  it("links every record only to a record named earlier, in the right table", () => {
    const named = new Map<string, string>();
    const parentOf: Record<string, string> = {
      ForeignKey: "Contacts",
      ID_Contact: "Contacts",
      ID_Deal: "Deal",
    };
    for (const { table, records } of sample.tables) {
      for (const record of records) {
        for (const [keyField, ref] of Object.entries(record.links ?? {})) {
          expect(parentOf[keyField]).toBeDefined();
          expect(named.get(ref)).toBe(parentOf[keyField]);
        }
        if (record.ref) {
          expect(named.has(record.ref)).toBe(false);
          named.set(record.ref, table);
        }
      }
    }
  });

  it("links every child record to its contact", () => {
    for (const { table, records } of sample.tables.slice(1)) {
      const key =
        table === "Deal" || table === "Activity" ? "ID_Contact" : "ForeignKey";
      for (const record of records) {
        expect(record.links?.[key]).toMatch(/^contact-/u);
      }
    }
  });

  it("closes only Won and Lost deals, and dates relative to the load", () => {
    const deals = sample.tables.find(({ table }) => table === "Deal");
    for (const record of deals?.records ?? []) {
      const stage = record.fields?.Stage ?? "";
      expect(record.days?.Date_Closed !== undefined).toBe(!isOpenStage(stage));
      expect(record.fields?.Date_ExpectedClose).toBeUndefined();
    }
  });

  it("dates every record on a weekday, counted from the load week's Monday", () => {
    const anchor = sampleAnchor(TODAY);
    expect(anchor.getDay()).toBe(1);
    for (const { records } of sample.tables) {
      for (const record of records) {
        for (const [dateField, days] of Object.entries(record.days ?? {})) {
          const day = new Date(
            anchor.getFullYear(),
            anchor.getMonth(),
            anchor.getDate() + days
          ).getDay();
          expect([0, 6], `${dateField} ${days}`).not.toContain(day);
        }
      }
    }
  });

  it("holds the book the README describes", () => {
    expect(
      Object.fromEntries(
        sample.tables.map(({ table, records }) => [table, records.length])
      )
    ).toEqual({
      Activity: 75,
      Addresses: 7,
      Contacts: 18,
      Deal: 17,
      "Email Addresses": 19,
      "Phone Numbers": 19,
    });
  });
});
