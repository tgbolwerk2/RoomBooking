import { ZActivity } from "@/config/schemas/filemaker/Activity";
import type { TActivity } from "@/config/schemas/filemaker/Activity";
import { ZAddresses } from "@/config/schemas/filemaker/Addresses";
import type { TAddresses } from "@/config/schemas/filemaker/Addresses";
import { ZContacts } from "@/config/schemas/filemaker/Contacts";
import type { TContacts } from "@/config/schemas/filemaker/Contacts";
import { ZDeal } from "@/config/schemas/filemaker/Deal";
import type { TDeal } from "@/config/schemas/filemaker/Deal";
import { ZEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import type { TEmailAddresses } from "@/config/schemas/filemaker/EmailAddresses";
import { ZPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import type { TPhoneNumbers } from "@/config/schemas/filemaker/PhoneNumbers";
import { COMPANY_PAGE_SCRIPT, CONTACT_PAGE_SCRIPT } from "@/data/page-loads";
import { RECORDS_SCRIPT } from "@/data/records";
import { DASHBOARD_SCRIPT } from "@/features/dashboard/api";
import { STAGE_PROBABILITY } from "@/features/deals/stages";
import { VALUE_LIST_SCRIPT } from "@/features/value-lists/api";
import { escapeFindText } from "@/lib/filemaker";
import { fullName } from "@/lib/names";

import type { FieldValues, MockDataApi, MockRecord } from "./mock-data-api";
import { mockDevServer } from "./mock-dev-server";
import { mockLoadSampleData } from "./mock-load-sample-data";
import type { StartState } from "./mock-load-sample-data";
import { mockSaveChanges } from "./mock-save-changes";
import type { SaveChangesOptions } from "./mock-save-changes";
import { mockSql } from "./mock-sql";
import { layoutRecord } from "./records";

export const LAYOUTS = {
  activities: "API_Activity",
  addresses: "API_Addresses",
  contacts: "API_Contacts",
  deals: "API_Deal",
  emails: "API_Email Addresses",
  phones: "API_Phone Numbers",
} as const;

/**
 * A sample contact's name as the app shows it, in the language's name order:
 * "Ada Lovelace" in English, "Lovelace Ada" in Japanese.
 */
export const shown = (english: string): string => {
  const [given = "", family = ""] = english.split(" ");
  return fullName(given, family);
};

/** The day every scenario test runs on: Monday, October 5, 2026, at noon. */
export const TODAY = new Date(2026, 9, 5, 12);

/** The file's value lists, as `Get Value List Items ( names )` returns them. */
export const VALUE_LISTS = {
  ActivityType: ["Call", "Email", "Meeting", "Note", "Task"],
  "Address Type": ["Home", "Work"],
  ContactStatus: ["Lead", "Prospect", "Customer", "Partner", "Inactive"],
  DealStage: ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"],
  "Email Type": ["Work", "Personal"],
  "Phone Type": ["Home", "Mobile", "Work", "Fax"],
  Title: ["Mr.", "Mrs.", "Ms.", "-", "Prof.", "-"],
};

export const contact = (overrides: Partial<TContacts>): TContacts =>
  layoutRecord(ZContacts, {
    CreatedBy: "Admin",
    CreationTimestamp: "09/01/2026 09:00:00",
    ModificationTimestamp: "09/01/2026 09:00:00",
    ModifiedBy: "Admin",
    ...overrides,
  });

export const DEFAULT_CONTACTS: TContacts[] = [
  contact({
    Company: "Analytical Engines",
    "Email Addresses::Address": "ada@engines.example",
    "First Name": "Ada",
    "Job Title": "Chief Scientist",
    "Last Name": "Lovelace",
    "Phone Numbers::Number": "(555) 010-0101",
    PrimaryKey: "C-1",
    Status: "Customer",
    Title: "Ms.",
  }),
  contact({
    Company: "US Navy",
    "Email Addresses::Address": "grace@navy.example",
    "First Name": "Grace",
    "Last Name": "Hopper",
    "Phone Numbers::Number": "+1 555 0102",
    PrimaryKey: "C-2",
    Status: "Prospect",
  }),
  contact({
    Company: "Bletchley Park",
    "First Name": "Alan",
    "Last Name": "Turing",
    PrimaryKey: "C-3",
    Status: "Lead",
  }),
];

const emailRecord = (overrides: Partial<TEmailAddresses>) =>
  layoutRecord(ZEmailAddresses, {
    CreationTimestamp: "09/01/2026 09:00:00",
    ...overrides,
  });
const phoneRecord = (overrides: Partial<TPhoneNumbers>) =>
  layoutRecord(ZPhoneNumbers, {
    CreationTimestamp: "09/01/2026 09:00:00",
    ...overrides,
  });

export const DEFAULT_EMAILS: TEmailAddresses[] = [
  emailRecord({
    Address: "ada@engines.example",
    ForeignKey: "C-1",
    PrimaryKey: "E-1",
    Type: "Work",
  }),
  emailRecord({
    Address: "grace@navy.example",
    ForeignKey: "C-2",
    PrimaryKey: "E-2",
    Type: "Work",
  }),
];

export const DEFAULT_PHONES: TPhoneNumbers[] = [
  phoneRecord({
    ForeignKey: "C-1",
    Number: "(555) 010-0101",
    PrimaryKey: "P-1",
    Type: "Work",
  }),
  phoneRecord({
    ForeignKey: "C-2",
    Number: "+1 555 0102",
    PrimaryKey: "P-2",
    Type: "Mobile",
  }),
];

export const DEFAULT_ADDRESSES: TAddresses[] = [
  layoutRecord(ZAddresses, {
    "Address Line 1": "12 St James's Square",
    City: "London",
    Country: "United Kingdom",
    CreationTimestamp: "09/01/2026 09:00:00",
    ForeignKey: "C-1",
    "Postal Code": "SW1Y 4JH",
    PrimaryKey: "AD-1",
    Type: "Work",
  }),
];

/** A deal with FileMaker's two calculations worked out from its stage. */
export const deal = (overrides: Partial<TDeal>): TDeal => {
  const probability = STAGE_PROBABILITY[String(overrides.Stage)] ?? 0;
  return layoutRecord(ZDeal, {
    AmountWeighted_calc: Number(overrides.Amount || 0) * probability,
    Probability_calc: probability,
    recCreateTimestamp: "09/01/2026 09:00:00",
    ...overrides,
  });
};

export const DEFAULT_DEALS: TDeal[] = [
  deal({
    Amount: 50_000,
    Date_ExpectedClose: "10/20/2026",
    ID: "D-1",
    ID_Contact: "C-1",
    Name: "Difference engine",
    Stage: "Negotiation",
  }),
  deal({
    Amount: 20_000,
    Date_ExpectedClose: "09/30/2026",
    ID: "D-2",
    ID_Contact: "C-2",
    Name: "Compiler licence",
    Stage: "Proposal",
  }),
  deal({
    Amount: 10_000,
    Date_Closed: "10/02/2026",
    Date_ExpectedClose: "09/15/2026",
    ID: "D-3",
    ID_Contact: "C-3",
    Name: "Bombe maintenance",
    Stage: "Won",
  }),
];

export const activity = (overrides: Partial<TActivity>): TActivity =>
  layoutRecord(ZActivity, {
    Done: 1,
    recCreateTimestamp: "09/01/2026 09:00:00",
    ...overrides,
  });

export const DEFAULT_ACTIVITIES: TActivity[] = [
  activity({
    Date_Activity: "10/01/2026",
    Date_Completed: "10/01/2026",
    ID: "A-1",
    ID_Contact: "C-1",
    ID_Deal: "D-1",
    Notes: "Agreed the timeline.",
    Subject: "Kick-off call",
    Type: "Call",
  }),
  activity({
    Date_Activity: "10/03/2026",
    Done: 0,
    ID: "A-2",
    ID_Contact: "C-2",
    ID_Deal: "D-2",
    Subject: "Chase the signed proposal",
    Type: "Task",
  }),
  activity({
    Date_Activity: "08/01/2026",
    Date_Completed: "08/01/2026",
    ID: "A-3",
    ID_Contact: "C-3",
    Subject: "Intro email",
    Type: "Email",
  }),
  activity({
    Date_Activity: "",
    Done: 0,
    ID: "A-4",
    ID_Contact: "C-1",
    Subject: "Send the annual report",
    Type: "Task",
  }),
];

/** `M/D/YYYY` to `YYYY-MM-DD`, as FileMaker's SQL reports dates. */
const iso = (value: unknown): string => {
  const [month = "", day = "", year = ""] = String(value ?? "").split("/");
  return year
    ? `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
    : "";
};

const fields = (records: MockRecord[]) =>
  records.map((record) => record.fieldData);

const num = (value: unknown) => Number(value || 0);

const isOpen = (stage: unknown) => stage !== "Won" && stage !== "Lost";

/** Rows as ExecuteSQL's text, with the separators the scripts use. */
const sqlText = (rows: (string | number)[][]) =>
  rows
    .map((row) => row.map(String).join(String.fromCodePoint(31)))
    .join(String.fromCodePoint(30));

const maxDate = (dates: string[]) =>
  dates.filter(Boolean).toSorted().at(-1) ?? "";

/**
 * Stand in for FileMaker's relationships and calculations: related contact
 * fields on deals and activities, the deal name on an activity, the stage
 * probability, and the cascade from a contact to everything it owns.
 */
const wireRelationships = (dataApi: MockDataApi) => {
  const contactFields = (key: unknown): FieldValues => {
    const found = dataApi
      .records(LAYOUTS.contacts)
      .find((record) => record.fieldData.PrimaryKey === key)?.fieldData;
    return {
      "Contacts::Company": found?.Company ?? "",
      "Contacts::First Name": found?.["First Name"] ?? "",
      "Contacts::Last Name": found?.["Last Name"] ?? "",
    };
  };
  return { contactFields };
};

/**
 * Seed every API layout, the value list script and the SQL the app runs, all
 * answering from the same records, so every screen agrees the way it would
 * in FileMaker. SQL is computed when it is asked, so writes show up in it.
 */
export const seedCrm = ({
  activities = DEFAULT_ACTIVITIES,
  addresses = DEFAULT_ADDRESSES,
  contacts = DEFAULT_CONTACTS,
  deals = DEFAULT_DEALS,
  emails = DEFAULT_EMAILS,
  phones = DEFAULT_PHONES,
  freshCopy = false,
}: {
  contacts?: TContacts[];
  emails?: TEmailAddresses[];
  phones?: TPhoneNumbers[];
  addresses?: TAddresses[];
  deals?: TDeal[];
  activities?: TActivity[];
  /** A fresh copy, as Start App marks one: the app loads its sample once. */
  freshCopy?: boolean;
} = {}) => {
  const dataApi = mockDevServer.dataApi();
  const { contactFields } = wireRelationships(dataApi);
  // Related fields come from the related record, as FileMaker shows them.
  const related = (key: unknown) => {
    const found = contacts.find((record) => record.PrimaryKey === key);
    return {
      "Contacts::Company": found?.Company ?? "",
      "Contacts::First Name": found?.["First Name"] ?? "",
      "Contacts::Last Name": found?.["Last Name"] ?? "",
    };
  };
  const dealName = (key: unknown) =>
    deals.find((record) => record.ID === key)?.Name ?? "";
  const seededDeals = deals.map((record) => ({
    ...record,
    ...related(record.ID_Contact),
  }));
  const seededActivities = activities.map((record) => ({
    ...record,
    ...related(record.ID_Contact),
    "Activity_Deal::Name": dealName(record.ID_Deal),
  }));
  let nextKey = 100;
  const key = (prefix: string) => {
    nextKey += 1;
    return `${prefix}-${nextKey}`;
  };
  const stamp = "10/05/2026 12:00:00";

  const contactLayout = dataApi.layout(
    LAYOUTS.contacts,
    contacts,
    "Contacts",
    () =>
      layoutRecord(ZContacts, {
        CreationTimestamp: stamp,
        ModificationTimestamp: stamp,
        PrimaryKey: key("C"),
      })
  );
  dataApi.layout(LAYOUTS.emails, emails, "Email Addresses", () =>
    layoutRecord(ZEmailAddresses, {
      CreationTimestamp: stamp,
      PrimaryKey: key("E"),
    })
  );
  dataApi.layout(LAYOUTS.phones, phones, "Phone Numbers", () =>
    layoutRecord(ZPhoneNumbers, {
      CreationTimestamp: stamp,
      PrimaryKey: key("P"),
    })
  );
  dataApi.layout(LAYOUTS.addresses, addresses, "Addresses", () =>
    layoutRecord(ZAddresses, {
      CreationTimestamp: stamp,
      PrimaryKey: key("AD"),
    })
  );
  const dealLayout = dataApi.layout(
    LAYOUTS.deals,
    seededDeals,
    "Deal",
    (sent) => {
      const probability = STAGE_PROBABILITY[String(sent.Stage)] ?? 0;
      return layoutRecord(ZDeal, {
        ...contactFields(sent.ID_Contact),
        AmountWeighted_calc: num(sent.Amount) * probability,
        ID: key("D"),
        Probability_calc: probability,
        recCreateTimestamp: stamp,
      });
    }
  );
  const activityLayout = dataApi.layout(
    LAYOUTS.activities,
    seededActivities,
    "Activity",
    (sent) =>
      layoutRecord(ZActivity, {
        ...contactFields(sent.ID_Contact),
        "Activity_Deal::Name": String(
          dataApi
            .records(LAYOUTS.deals)
            .find((record) => record.fieldData.ID === sent.ID_Deal)?.fieldData
            .Name ?? ""
        ),
        Done: 0,
        ID: key("A"),
        recCreateTimestamp: stamp,
      })
  );
  // The file's cascade deletes: a contact takes everything it owns with it.
  contactLayout.whenDeleted((removed) => {
    const owner = removed.fieldData.PrimaryKey;
    for (const layout of [
      dataApi.layout(LAYOUTS.emails),
      dataApi.layout(LAYOUTS.phones),
      dataApi.layout(LAYOUTS.addresses),
    ]) {
      layout.removeWhere((record) => record.fieldData.ForeignKey === owner);
    }
    dealLayout.removeWhere((record) => record.fieldData.ID_Contact === owner);
    activityLayout.removeWhere(
      (record) => record.fieldData.ID_Contact === owner
    );
  });

  // Every app write: one transaction through `Save CRM Changes`. A saved deal
  // or activity shows its related contact, and a deal its stage's figures.
  const saveOptions: SaveChangesOptions = {
    derive: (table, saved) => {
      if (table === "Deal") {
        const probability = STAGE_PROBABILITY[String(saved.Stage)] ?? 0;
        return {
          ...contactFields(saved.ID_Contact),
          AmountWeighted_calc: num(saved.Amount) * probability,
          Probability_calc: probability,
        };
      }
      if (table === "Activity") {
        return {
          ...contactFields(saved.ID_Contact),
          "Activity_Deal::Name": String(
            dataApi
              .records(LAYOUTS.deals)
              .find((record) => record.fieldData.ID === saved.ID_Deal)
              ?.fieldData.Name ?? ""
          ),
        };
      }
      return {};
    },
    layouts: {
      Activity: LAYOUTS.activities,
      Addresses: LAYOUTS.addresses,
      Contacts: LAYOUTS.contacts,
      Deal: LAYOUTS.deals,
      "Email Addresses": LAYOUTS.emails,
      "Phone Numbers": LAYOUTS.phones,
    },
  };
  mockSaveChanges(dataApi, saveOptions);
  const startState: StartState = { freshCopy };
  mockLoadSampleData(dataApi, startState, saveOptions);

  mockDevServer.script(VALUE_LIST_SCRIPT, (param) => {
    const { names } = JSON.parse(param) as { names: string[] };
    return {
      data: Object.fromEntries(
        names.map((name) => [
          name,
          VALUE_LISTS[name as keyof typeof VALUE_LISTS] ?? [],
        ])
      ),
      errorCode: 0,
    };
  });

  const current = {
    activities: () => fields(dataApi.records(LAYOUTS.activities)),
    contacts: () => fields(dataApi.records(LAYOUTS.contacts)),
    deals: () => fields(dataApi.records(LAYOUTS.deals)),
  };
  const companyOf = (contactKey: unknown) =>
    current.contacts().find((record) => record.PrimaryKey === contactKey)
      ?.Company;

  // FileMaker's SQL answers, from the current records. The page scripts and
  // the app's own runSql calls share them.
  const overviewRows = ({
    monthStart,
    today,
    winRateStart,
  }: {
    monthStart: string;
    today: string;
    winRateStart: string;
  }) => {
    const allDeals = current.deals();
    const open = allDeals.filter((record) => isOpen(record.Stage));
    const wonMonth = allDeals.filter(
      (record) =>
        record.Stage === "Won" && iso(record.Date_Closed) >= monthStart
    );
    const closedRecently = allDeals.filter(
      (record) =>
        !isOpen(record.Stage) && iso(record.Date_Closed) >= winRateStart
    );
    const planned = current
      .activities()
      .filter((record) => num(record.Done) === 0);
    const rows: (string | number)[][] = [
      ["contacts", "", current.contacts().length, 0, 0],
      [
        "open",
        "",
        open.length,
        open.reduce((sum, record) => sum + num(record.Amount), 0),
        open.reduce((sum, record) => sum + num(record.AmountWeighted_calc), 0),
      ],
      [
        "won",
        "",
        wonMonth.length,
        wonMonth.reduce((sum, record) => sum + num(record.Amount), 0),
        0,
      ],
    ];
    for (const stage of ["Won", "Lost"]) {
      const count = closedRecently.filter(
        (record) => record.Stage === stage
      ).length;
      if (count > 0) {
        rows.push(["closed", stage, count, 0, 0]);
      }
    }
    rows.push([
      "tasks",
      "",
      planned.length,
      planned.filter(
        (record) => record.Date_Activity && iso(record.Date_Activity) < today
      ).length,
      0,
    ]);
    const stages = new Map<string, [number, number]>();
    for (const record of allDeals) {
      const [count, value] = stages.get(String(record.Stage)) ?? [0, 0];
      stages.set(String(record.Stage), [count + 1, value + num(record.Amount)]);
    }
    for (const [stage, [count, value]] of stages) {
      rows.push(["stage", stage, count, value, 0]);
    }
    return rows;
  };

  const quietRows = () => {
    const rows: (string | number)[][] = [];
    const dealContacts = new Set(
      current
        .deals()
        .filter((record) => isOpen(record.Stage))
        .map((record) => String(record.ID_Contact))
    );
    for (const record of current.contacts()) {
      if (dealContacts.has(String(record.PrimaryKey))) {
        rows.push([
          "deal",
          String(record.PrimaryKey),
          String(record["First Name"]),
          String(record["Last Name"]),
          String(record.Company),
          "1900-01-01",
        ]);
      }
    }
    const last = new Map<string, string[]>();
    for (const record of current.activities()) {
      if (num(record.Done) === 1) {
        const list = last.get(String(record.ID_Contact)) ?? [];
        list.push(iso(record.Date_Activity));
        last.set(String(record.ID_Contact), list);
      }
    }
    for (const [contactKey, dates] of last) {
      rows.push(["last", contactKey, "", "", "", maxDate(dates)]);
    }
    return rows;
  };

  const companyRows = () => {
    const rows: (string | number)[][] = [];
    const byCompany = new Map<string, number>();
    for (const record of current.contacts()) {
      if (record.Company) {
        const name = String(record.Company);
        byCompany.set(name, (byCompany.get(name) ?? 0) + 1);
      }
    }
    for (const [name, count] of byCompany) {
      rows.push(["contacts", name, count, 0, "1900-01-01"]);
    }
    const tally = (tag: string, include: (stage: unknown) => boolean) => {
      const totals = new Map<string, [number, number]>();
      for (const record of current.deals()) {
        const company = companyOf(record.ID_Contact);
        if (company && include(record.Stage)) {
          const [count, value] = totals.get(String(company)) ?? [0, 0];
          totals.set(String(company), [count + 1, value + num(record.Amount)]);
        }
      }
      for (const [name, [count, value]] of totals) {
        rows.push([tag, name, count, value, "1900-01-01"]);
      }
    };
    tally("open", isOpen);
    tally("won", (stage) => stage === "Won");
    const last = new Map<string, string[]>();
    for (const record of current.activities()) {
      const company = companyOf(record.ID_Contact);
      if (company && num(record.Done) === 1) {
        const list = last.get(String(company)) ?? [];
        list.push(iso(record.Date_Activity));
        last.set(String(company), list);
      }
    }
    for (const [name, dates] of last) {
      rows.push(["last", name, 0, 0, maxDate(dates)]);
    }
    return rows;
  };

  const conversationRows = (start: string) => {
    const counts = new Map<string, number>();
    for (const record of current.activities()) {
      const date = iso(record.Date_Activity);
      if (num(record.Done) === 1 && date >= start) {
        const group = `${date}|${String(record.Type)}`;
        counts.set(group, (counts.get(group) ?? 0) + 1);
      }
    }
    return [...counts].map(([group, count]) => [...group.split("|"), count]);
  };

  /** Each contact's latest completed activity, as FileMaker's SQL gives it. */
  const lastContactedRows = () => {
    const latest = new Map<string, string>();
    for (const record of current.activities()) {
      const date = iso(record.Date_Activity);
      const contactKey = String(record.ID_Contact);
      if (num(record.Done) === 1 && date > (latest.get(contactKey) ?? "")) {
        latest.set(contactKey, date);
      }
    }
    return [...latest];
  };

  const queries = mockSql([
    [
      /^SELECT "ID_Contact", MAX\("Date_Activity"\)/u,
      () => lastContactedRows(),
    ],
    [/^SELECT 'contacts', "Company"/u, companyRows],
    [
      /^SELECT 'last', "ID_Contact"/u,
      (_sql, params) => {
        const keys = new Set(params.map(String));
        const rows: (string | number)[][] = [];
        for (const contactKey of keys) {
          const done = current
            .activities()
            .filter(
              (record) =>
                record.ID_Contact === contactKey && num(record.Done) === 1
            )
            .map((record) => iso(record.Date_Activity));
          if (done.length > 0) {
            rows.push(["last", contactKey, 0, 0, maxDate(done)]);
          }
          const open = current
            .deals()
            .filter(
              (record) =>
                record.ID_Contact === contactKey && isOpen(record.Stage)
            );
          if (open.length > 0) {
            rows.push([
              "open",
              contactKey,
              open.length,
              open.reduce((sum, record) => sum + num(record.Amount), 0),
              "1900-01-01",
            ]);
          }
        }
        return rows;
      },
    ],
    [
      /SELECT DISTINCT "Company"/u,
      () =>
        [...new Set(current.contacts().map((record) => String(record.Company)))]
          .filter(Boolean)
          .toSorted()
          .map((name) => [name]),
    ],
  ]);

  /** One Data API read, as Execute FileMaker Data API answers it in a script. */
  const read = (request: Record<string, unknown>) => {
    const [answer] = dataApi.execute(
      JSON.stringify({ requests: [{ action: "read", id: "1", ...request }] })
    ).responses;
    if (answer?.messages[0]?.code === "401") {
      return { data: [], dataInfo: { foundCount: 0 } };
    }
    if (answer?.messages[0]?.code !== "0") {
      throw new Error(answer?.messages[0]?.message ?? "Data API read failed");
    }
    return answer.response;
  };

  // `Get CRM Records`: every eager table in one call, and last contacted.
  mockDevServer.script(RECORDS_SCRIPT, (param) => {
    const { limit = 5000 } = JSON.parse(param) as { limit?: number };
    const all = (layoutName: string) => read({ layouts: layoutName, limit });
    return {
      data: {
        addresses: all(LAYOUTS.addresses),
        contacts: all(LAYOUTS.contacts),
        deals: all(LAYOUTS.deals),
        emails: all(LAYOUTS.emails),
        freshCopy: startState.freshCopy,
        lastContacted: sqlText(lastContactedRows()),
        phones: all(LAYOUTS.phones),
      },
      errorCode: 0,
    };
  });

  // The page scripts, doing what the ones in the file do: the same reads and
  // the same SQL, in one call.
  mockDevServer.script(DASHBOARD_SCRIPT, (param) => {
    const dates = JSON.parse(param) as Record<string, string | number>;
    const before = `<${dates.todayFm}`;
    return {
      data: {
        conversations: sqlText(
          conversationRows(String(dates.conversationStart))
        ),
        dueNow: read({
          layouts: LAYOUTS.activities,
          limit: dates.limit,
          query: [{ Date_Activity: `<=${dates.todayFm}`, Done: "0" }],
          sort: [
            { fieldName: "Date_Activity", sortOrder: "ascend" },
            { fieldName: "recCreateTimestamp", sortOrder: "ascend" },
          ],
        }),
        overdueDeals: read({
          layouts: LAYOUTS.deals,
          limit: dates.limit,
          query: ["Lead", "Qualified", "Proposal", "Negotiation"].map(
            (stage) => ({
              Date_ExpectedClose: before,
              Stage: `==${stage}`,
            })
          ),
          sort: [{ fieldName: "Date_ExpectedClose", sortOrder: "ascend" }],
        }),
        overview: sqlText(
          overviewRows({
            monthStart: String(dates.monthStart),
            today: String(dates.today),
            winRateStart: String(dates.winRateStart),
          })
        ),
        quiet: sqlText(quietRows()),
        recent: read({
          layouts: LAYOUTS.activities,
          limit: dates.recentLimit,
          query: [{ Done: "1" }],
          sort: [
            { fieldName: "Date_Activity", sortOrder: "descend" },
            { fieldName: "recCreateTimestamp", sortOrder: "descend" },
          ],
        }),
      },
      errorCode: 0,
    };
  });

  mockDevServer.script(CONTACT_PAGE_SCRIPT, (param) => {
    const { contactKey } = JSON.parse(param) as { contactKey: string };
    const found = dataApi
      .records(LAYOUTS.contacts)
      .find((record) => record.fieldData.PrimaryKey === contactKey);
    if (!found) {
      return { data: { contact: null }, errorCode: 0 };
    }
    const byKey = `==${String(found.fieldData.PrimaryKey)}`;
    const oldestFirst = [
      { fieldName: "CreationTimestamp", sortOrder: "ascend" },
    ];
    return {
      data: {
        activities: read({
          layouts: LAYOUTS.activities,
          limit: 200,
          query: [{ ID_Contact: byKey }],
          sort: [
            { fieldName: "Date_Activity", sortOrder: "descend" },
            { fieldName: "recCreateTimestamp", sortOrder: "descend" },
          ],
        }),
        addresses: read({
          layouts: LAYOUTS.addresses,
          query: [{ ForeignKey: byKey }],
          sort: oldestFirst,
        }),
        contact: found,
        deals: read({
          layouts: LAYOUTS.deals,
          query: [{ ID_Contact: byKey }],
          sort: [{ fieldName: "Date_ExpectedClose", sortOrder: "descend" }],
        }),
        emails: read({
          layouts: LAYOUTS.emails,
          query: [{ ForeignKey: byKey }],
          sort: oldestFirst,
        }),
        phones: read({
          layouts: LAYOUTS.phones,
          query: [{ ForeignKey: byKey }],
          sort: oldestFirst,
        }),
      },
      errorCode: 0,
    };
  });

  mockDevServer.script(COMPANY_PAGE_SCRIPT, (param) => {
    const { activityLimit, company } = JSON.parse(param) as {
      company: string;
      activityLimit: number;
    };
    const byName = `==${escapeFindText(company)}`;
    return {
      data: {
        activities: read({
          layouts: LAYOUTS.activities,
          limit: activityLimit,
          query: [{ "Contacts::Company": byName, Done: "1" }],
          sort: [{ fieldName: "Date_Activity", sortOrder: "descend" }],
        }),
        deals: read({
          layouts: LAYOUTS.deals,
          query: [{ "Contacts::Company": byName }],
          sort: [{ fieldName: "Date_ExpectedClose", sortOrder: "descend" }],
        }),
        people: read({
          layouts: LAYOUTS.contacts,
          query: [{ Company: byName }],
          sort: [
            { fieldName: "Last Name", sortOrder: "ascend" },
            { fieldName: "First Name", sortOrder: "ascend" },
          ],
        }),
        summary: sqlText(companyRows().filter(([, name]) => name === company)),
      },
      errorCode: 0,
    };
  });

  return { dataApi, queries, startState };
};

/** One field of every record on a layout, for terse assertions. */
export const column = (
  dataApi: MockDataApi,
  layoutName: string,
  field: string
) => dataApi.records(layoutName).map((record) => record.fieldData[field]);
