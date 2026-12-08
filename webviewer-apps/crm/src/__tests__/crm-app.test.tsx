import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { TAddresses } from "@/config/schemas/filemaker/Addresses";
import { COMPANY_PAGE_SCRIPT, CONTACT_PAGE_SCRIPT } from "@/data/page-loads";
import { SAVE_SCRIPT } from "@/data/save-changes";
import { addressLines } from "@/features/contact-methods/rules";
import { DASHBOARD_SCRIPT } from "@/features/dashboard/api";
import { SAMPLE_SCRIPT } from "@/features/sample-data/load-sample-data";
import {
  formatCurrency,
  formatCurrencyShort,
  formatDayMonth,
  formatPercent,
} from "@/lib/format";
import { freezeScenarioClock } from "@/test/clock";
import {
  activity,
  column,
  DEFAULT_ACTIVITIES,
  DEFAULT_ADDRESSES,
  DEFAULT_EMAILS,
  LAYOUTS,
  seedCrm,
  shown,
} from "@/test/crm-scenario";
import { mockDevServer } from "@/test/mock-dev-server";
import { renderApp } from "@/test/render-app";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const dashboardTilesOpenPipelineHint = (deals: number, weighted: string) =>
  `${count(deals, "open deal", "open deals")} · ${weighted} weighted`;

const dashboardTilesWonThisMonthHint = (deals: number, winRate: string) =>
  `${count(deals, "deal", "deals")}${winRate}`;

const pipelineBoardColumn = (stage: string, n: number) =>
  `${stage}: ${count(n, "deal", "deals")}`;

const dealsMoved = (name: string, stage: string) => `${name} moved to ${stage}`;

freezeScenarioClock();

const SETTLE = { timeout: 3000 };

/** The dashboard once the sample is in: its toast, then its figures. */
const expectSampleLoaded = async () => {
  expect(
    await screen.findByText("Sample data loaded", {}, SETTLE)
  ).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.queryByText("No contacts yet")).not.toBeInTheDocument();
  }, SETTLE);
  expect(await screen.findByText("Pipeline by stage")).toBeInTheDocument();
};

/** A file with no CRM records. */
const EMPTY = {
  activities: [],
  addresses: [],
  contacts: [],
  deals: [],
  emails: [],
  phones: [],
};

/** The find requests sent to one layout, newest last. */
const findsOn = (layout: string) =>
  mockDevServer
    .callsTo("ADK_execute_data_api")
    .flatMap(
      (call) =>
        (
          JSON.parse(call.param) as {
            requests: { layouts?: string; query?: Record<string, string>[] }[];
          }
        ).requests
    )
    .filter((request) => request.layouts === layout && request.query);

const card = (title: string) => {
  const heading = screen.getByText(title, {
    selector: "[data-slot=card-title]",
  });
  const element = heading.closest("[data-slot=card]");
  if (!(element instanceof HTMLElement)) {
    throw new TypeError(`No card titled ${title}`);
  }
  return within(element);
};

const openContact = async (recordId: string) =>
  await renderApp({ params: { recordId }, to: "/contacts/$recordId" });

/**
 * Calls the app made straight to the Data API or SQL. FileMaker performs one
 * script at a time, so each screen gathers its data in one script call
 * instead of one call per list.
 */
const dataCalls = () => [
  ...mockDevServer.callsTo("ADK_execute_data_api"),
  ...mockDevServer.callsTo("ADK_execute_sql"),
];

describe("calls to FileMaker", () => {
  it("loads the whole dashboard in one call", async () => {
    seedCrm();
    await renderApp();
    await screen.findByRole("region", {
      name: "Deals past their close date",
    });
    expect(mockDevServer.callsTo(DASHBOARD_SCRIPT)).toHaveLength(1);
    expect(dataCalls()).toHaveLength(0);
  });

  it("loads a contact page in one call", async () => {
    seedCrm();
    await openContact("1");
    await screen.findByText("Kick-off call");
    expect(mockDevServer.callsTo(CONTACT_PAGE_SCRIPT)).toHaveLength(1);
    expect(dataCalls()).toHaveLength(0);
  });

  it("loads a company page in one call", async () => {
    seedCrm();
    await renderApp({
      params: { company: "US Navy" },
      to: "/companies/$company",
    });
    await screen.findByText("Compiler licence");
    expect(mockDevServer.callsTo(COMPANY_PAGE_SCRIPT)).toHaveLength(1);
    expect(dataCalls()).toHaveLength(0);
  });

  it("explains a script's error instead of showing an empty page", async () => {
    seedCrm();
    mockDevServer.scriptResult(CONTACT_PAGE_SCRIPT, {
      errorCode: 802,
      message: "Unable to open the file",
    });
    await openContact("1");
    expect(await screen.findByText("FileMaker error 802.")).toBeInTheDocument();
  });
});

describe("dashboard", () => {
  it("summarises the pipeline from FileMaker's SQL", async () => {
    seedCrm();
    await renderApp();
    // Two open deals: $50,000 in Negotiation and $20,000 in Proposal.
    expect(
      await screen.findByText(formatCurrencyShort(70_000))
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        dashboardTilesOpenPipelineHint(2, formatCurrencyShort(47_500))
      )
    ).toBeInTheDocument();
    // Won on October 2, in the current month, and the only close in 90 days.
    expect(screen.getByText(formatCurrencyShort(10_000))).toBeInTheDocument();
    expect(
      screen.getByText(
        dashboardTilesWonThisMonthHint(
          1,
          ` · ${formatPercent(1)} win rate, 90 days`
        )
      )
    ).toBeInTheDocument();
    expect(screen.getByText("2 follow-ups planned")).toBeInTheDocument();
  });

  it("calls out overdue follow-ups, slipping deals and quiet contacts", async () => {
    seedCrm();
    await renderApp();
    await screen.findByText("Needs attention");
    const attention = card("Needs attention");
    expect(
      await attention.findByText("Chase the signed proposal")
    ).toBeInTheDocument();
    expect(attention.getByText(`Overdue · 2 days ago`)).toBeInTheDocument();
    // Compiler licence was expected on September 30.
    expect(
      within(
        attention.getByRole("region", {
          name: "Deals past their close date",
        })
      ).getByText("Compiler licence")
    ).toBeInTheDocument();
    // Grace has an open deal and no completed activity at all.
    const quiet = within(
      await attention.findByRole("region", {
        name: "Gone quiet",
      })
    );
    expect(
      quiet.getByRole("button", { name: shown("Grace Hopper") })
    ).toBeInTheDocument();
    expect(quiet.getByText(/never contacted/u)).toBeInTheDocument();
  });

  it("charts conversations, with the same numbers as a table", async () => {
    seedCrm();
    await renderApp();
    await screen.findByText("Conversations");
    const conversations = card("Conversations");
    await userEvent.click(
      conversations.getByRole("tab", {
        name: "Table",
      })
    );
    const rows = await conversations.findAllByRole("row");
    // The only conversation in twelve weeks is the October 1 call.
    const totals = rows.slice(1).map((row) =>
      within(row)
        .getAllByRole("cell")
        .map((cell) => cell.textContent)
    );
    expect(totals[0]).toEqual([
      formatDayMonth(new Date(2026, 9, 5)),
      "0",
      "0",
      "0",
      "0",
    ]);
    expect(totals[1]).toEqual([
      formatDayMonth(new Date(2026, 8, 28)),
      "1",
      "0",
      "0",
      "1",
    ]);
  });

  it("offers sample data when an empty file is not a fresh copy", async () => {
    seedCrm(EMPTY);
    await renderApp();
    expect(await screen.findByText("No contacts yet")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Load sample data" })
    ).toBeInTheDocument();
    expect(mockDevServer.callsTo(SAMPLE_SCRIPT)).toHaveLength(0);
  });

  it("loads the sample by itself, once, in an empty fresh copy", async () => {
    const { startState } = seedCrm({ ...EMPTY, freshCopy: true });
    await renderApp();
    await expectSampleLoaded();
    expect(mockDevServer.callsTo(SAMPLE_SCRIPT)).toHaveLength(1);
    expect(startState.freshCopy).toBe(false);
  });

  it("shows progress while the fresh copy's sample loads", async () => {
    const { startState } = seedCrm({ ...EMPTY, freshCopy: true });
    const gate = Promise.withResolvers();
    startState.loadGate = gate.promise;
    await renderApp();
    await waitFor(() => {
      expect(mockDevServer.callsTo(SAMPLE_SCRIPT)).toHaveLength(1);
    }, SETTLE);
    expect(screen.getByText("Loading sample data…")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Load sample data" })
    ).not.toBeInTheDocument();
    gate.resolve(true);
    await expectSampleLoaded();
  });

  it("leaves a file that has data alone, even a fresh copy", async () => {
    seedCrm({ freshCopy: true });
    await renderApp();
    // The seeded records are on screen, so the start state has been read.
    const seeded = await screen.findAllByText(/Difference engine/u, {}, SETTLE);
    expect(seeded.length).toBeGreaterThan(0);
    expect(screen.queryByText("No contacts yet")).not.toBeInTheDocument();
    expect(mockDevServer.callsTo(SAMPLE_SCRIPT)).toHaveLength(0);
  });

  it("loads the sample from the button, in one call", async () => {
    seedCrm(EMPTY);
    await renderApp();
    await userEvent.click(
      await screen.findByRole("button", { name: "Load sample data" })
    );
    await expectSampleLoaded();
    expect(mockDevServer.callsTo(SAMPLE_SCRIPT)).toHaveLength(1);
    expect(mockDevServer.callsTo(SAVE_SCRIPT)).toHaveLength(0);
  });
});

describe("contacts", () => {
  it("lists contacts with their last contact and open pipeline", async () => {
    seedCrm();
    await renderApp({ to: "/contacts" });
    const link = await screen.findByRole("link", {
      name: shown("Ada Lovelace"),
    });
    const row = within(link.closest("tr") as HTMLElement);
    expect(row.getByText("Customer")).toBeInTheDocument();
    expect(
      await row.findByText(formatCurrencyShort(50_000))
    ).toBeInTheDocument();
    expect(row.getByText("4 days ago")).toBeInTheDocument();
    expect(screen.getByText("1–3 of 3 contacts")).toBeInTheDocument();
  });

  it("searches names, emails and phones in memory, asking FileMaker nothing", async () => {
    seedCrm();
    await renderApp({ to: "/contacts" });
    await screen.findByRole("link", { name: shown("Ada Lovelace") });
    await userEvent.type(screen.getByLabelText("Search contacts"), "0102");
    await waitFor(
      () =>
        expect(
          screen.queryByRole("link", { name: shown("Ada Lovelace") })
        ).not.toBeInTheDocument(),
      SETTLE
    );
    expect(
      screen.getByRole("link", { name: shown("Grace Hopper") })
    ).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Search contacts"));
    await userEvent.type(screen.getByLabelText("Search contacts"), "bletchley");
    expect(
      await screen.findByRole("link", { name: shown("Alan Turing") })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: shown("Grace Hopper") })
    ).not.toBeInTheDocument();
    expect(findsOn(LAYOUTS.contacts)).toEqual([]);
    expect(dataCalls()).toEqual([]);
  });

  it("says when nothing matches, and clears back to everyone", async () => {
    seedCrm();
    await renderApp({ search: { q: "zzz" }, to: "/contacts" });
    expect(await screen.findByText("No contacts match")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Clear filters" })
    );
    expect(
      await screen.findByRole("link", { name: shown("Ada Lovelace") })
    ).toBeInTheDocument();
  });

  it("adds a contact with a first email and phone, then opens it", async () => {
    const { dataApi } = seedCrm();
    const { router } = await renderApp({ to: "/contacts" });
    await userEvent.click(
      await screen.findByRole("button", { name: "New contact" })
    );
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("First name"), "Katherine");
    await userEvent.type(dialog.getByLabelText("Last name"), "Johnson");
    await userEvent.type(dialog.getByLabelText("Company"), "NASA");
    await userEvent.type(dialog.getByLabelText("Email"), "kj@nasa.example");
    await userEvent.type(dialog.getByLabelText("Phone"), "555 0199");
    await userEvent.click(dialog.getByRole("button", { name: "Add contact" }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/contacts/4")
    );
    const created = dataApi.records(LAYOUTS.contacts).at(-1)?.fieldData;
    expect(created).toMatchObject({
      Company: "NASA",
      "First Name": "Katherine",
      Status: "Lead",
    });
    expect(dataApi.records(LAYOUTS.emails).at(-1)?.fieldData).toMatchObject({
      Address: "kj@nasa.example",
      ForeignKey: created?.PrimaryKey,
      Type: "Work",
    });
    expect(dataApi.records(LAYOUTS.phones).at(-1)?.fieldData).toMatchObject({
      ForeignKey: created?.PrimaryKey,
      Number: "555 0199",
      Type: "Mobile",
    });
    expect(
      await screen.findByRole("heading", {
        level: 1,
        // The heading may carry an honorific after the name (様, 님).
        name: new RegExp(`^${shown("Katherine Johnson")}`, "u"),
      })
    ).toBeInTheDocument();
  });

  it("refuses an email address another contact already uses", async () => {
    const { dataApi } = seedCrm();
    await renderApp({ to: "/contacts" });
    await userEvent.click(
      await screen.findByRole("button", { name: "New contact" })
    );
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("First name"), "Augusta");
    await userEvent.type(dialog.getByLabelText("Email"), "ADA@engines.example");
    await userEvent.click(dialog.getByRole("button", { name: "Add contact" }));
    expect(
      await dialog.findByText(
        `${shown("Ada Lovelace")} already uses this address.`
      )
    ).toBeInTheDocument();
    expect(dataApi.records(LAYOUTS.contacts)).toHaveLength(3);
  });

  it("won't save a contact with no name or company", async () => {
    const { dataApi } = seedCrm();
    await renderApp({ to: "/contacts" });
    await userEvent.click(
      await screen.findByRole("button", { name: "New contact" })
    );
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Add contact" }));
    expect(
      dialog.getByText("Enter a name, or at least a company.")
    ).toBeInTheDocument();
    expect(mockDevServer.callsTo(SAVE_SCRIPT)).toHaveLength(0);
    expect(dataApi.records(LAYOUTS.contacts)).toHaveLength(3);
  });
});

describe("contact detail", () => {
  it("shows contact methods, plans, deals and history", async () => {
    seedCrm();
    await openContact("1");
    expect(
      await screen.findByRole("heading", {
        level: 1,
        name: new RegExp(shown("Ada Lovelace"), "u"),
      })
    ).toBeInTheDocument();
    expect(
      await screen.findByRole("link", { name: "(555) 010-0101" })
    ).toHaveAttribute("href", "tel:5550100101");
    // The address in the language's layout, one line per envelope line.
    for (const line of addressLines(DEFAULT_ADDRESSES[0] as TAddresses)) {
      expect(screen.getByText(line)).toBeInTheDocument();
    }
    expect(
      card("Up next").getByText("Send the annual report")
    ).toBeInTheDocument();
    expect(card("Up next").getByText("Someday")).toBeInTheDocument();
    expect(card("Deals").getByText("Difference engine")).toBeInTheDocument();
    expect(card("History").getByText("Kick-off call")).toBeInTheDocument();
    expect(
      card("History").getByText(
        new Date(2026, 9, 1).toLocaleDateString("en-US", {
          month: "long",
          year: "numeric",
        })
      )
    ).toBeInTheDocument();
  });

  it("adds, edits and deletes a phone number in place", async () => {
    const { dataApi } = seedCrm();
    await openContact("1");
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Add phone",
      })
    );
    const phones = within(
      screen.getByRole("region", { name: "Phone numbers" })
    );
    await userEvent.type(phones.getByLabelText("Phone"), "12");
    await userEvent.click(phones.getByRole("button", { name: "Save" }));
    expect(
      phones.getByText("A phone number needs at least three digits.")
    ).toBeInTheDocument();
    await userEvent.type(phones.getByLabelText("Phone"), "3 4567");
    await userEvent.click(phones.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(dataApi.records(LAYOUTS.phones)).toHaveLength(3)
    );
    expect(dataApi.records(LAYOUTS.phones).at(-1)?.fieldData).toMatchObject({
      ForeignKey: "C-1",
      Number: "123 4567",
      Type: "Mobile",
    });

    await userEvent.click(
      await phones.findByRole("button", {
        name: `Edit phone 123 4567`,
      })
    );
    const field = phones.getByLabelText("Phone");
    await userEvent.clear(field);
    await userEvent.type(field, "765 4321");
    await userEvent.click(phones.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(column(dataApi, LAYOUTS.phones, "Number")).toContain("765 4321")
    );

    await userEvent.click(
      await phones.findByRole("button", {
        name: `Delete phone 765 4321`,
      })
    );
    const confirm = within(await screen.findByRole("alertdialog"));
    expect(confirm.getByText("765 4321")).toBeInTheDocument();
    await userEvent.click(
      confirm.getByRole("button", {
        name: "Delete",
      })
    );
    await waitFor(() =>
      expect(dataApi.records(LAYOUTS.phones)).toHaveLength(2)
    );
  });

  it("keeps a record when its delete is cancelled", async () => {
    const { dataApi } = seedCrm();
    await openContact("1");
    await userEvent.click(
      await screen.findByRole("button", {
        name: `Delete email ada@engines.example`,
      })
    );
    const confirm = within(await screen.findByRole("alertdialog"));
    await userEvent.click(confirm.getByRole("button", { name: "Cancel" }));
    await waitFor(() =>
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
    );
    expect(mockDevServer.callsTo(SAVE_SCRIPT)).toHaveLength(0);
    expect(dataApi.records(LAYOUTS.emails)).toHaveLength(DEFAULT_EMAILS.length);
  });

  it("logs a call with a default subject, linked to the contact", async () => {
    const { dataApi } = seedCrm();
    await openContact("2");
    await screen.findByRole("heading", {
      level: 1,
      name: new RegExp(shown("Grace Hopper"), "u"),
    });
    await userEvent.click(
      screen.getAllByRole("button", {
        name: "Log activity",
      })[0] as HTMLElement
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(
      dialog.getByRole("combobox", {
        name: /Contact/u,
      })
    ).toHaveTextContent(shown("Grace Hopper"));
    await userEvent.type(dialog.getByLabelText("Notes"), "Wants a demo.");
    await userEvent.click(
      dialog.getByRole("button", {
        name: "Log activity",
      })
    );
    await waitFor(() =>
      expect(dataApi.records(LAYOUTS.activities)).toHaveLength(5)
    );
    expect(dataApi.records(LAYOUTS.activities).at(-1)?.fieldData).toMatchObject(
      {
        Date_Activity: "10/05/2026",
        Date_Completed: "10/05/2026",
        Done: 1,
        ID_Contact: "C-2",
        Notes: "Wants a demo.",
        Subject: `Call with ${shown("Grace Hopper")}`,
        Type: "Call",
      }
    );
    expect(
      await card("History").findByText(`Call with ${shown("Grace Hopper")}`)
    ).toBeInTheDocument();
  });

  it("ticks off a planned follow-up", async () => {
    const { dataApi } = seedCrm();
    await openContact("2");
    await userEvent.click(
      await screen.findByRole("checkbox", {
        name: "Mark Chase the signed proposal done",
      })
    );
    await waitFor(() =>
      expect(
        dataApi
          .records(LAYOUTS.activities)
          .find((record) => record.fieldData.ID === "A-2")?.fieldData
      ).toMatchObject({ Date_Completed: "10/05/2026", Done: 1 })
    );
    expect(await screen.findByText("Marked done")).toBeInTheDocument();
  });

  it("deletes a contact, with everything it owns, after confirming", async () => {
    const { dataApi } = seedCrm();
    const { router } = await openContact("1");
    await userEvent.click(
      await screen.findByRole("button", {
        name: "More actions",
      })
    );
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: "Delete contact",
      })
    );
    const confirm = within(await screen.findByRole("alertdialog"));
    expect(
      confirm.getByText(
        `This removes ${shown("Ada Lovelace")} with their phone numbers, email and postal addresses, deals and activity history. It can’t be undone.`
      )
    ).toBeInTheDocument();
    await userEvent.click(
      confirm.getByRole("button", { name: "Delete contact" })
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/contacts")
    );
    expect(column(dataApi, LAYOUTS.contacts, "PrimaryKey")).toEqual([
      "C-2",
      "C-3",
    ]);
    expect(column(dataApi, LAYOUTS.deals, "ID")).toEqual(["D-2", "D-3"]);
  });

  it("says so when the contact no longer exists", async () => {
    seedCrm();
    await openContact("99");
    expect(await screen.findByText("Contact not found")).toBeInTheDocument();
  });
});

describe("pipeline", () => {
  it("lays open deals out by stage, with each column's total", async () => {
    seedCrm();
    await renderApp({ to: "/pipeline" });
    const negotiation = within(
      await screen.findByRole("region", {
        name: pipelineBoardColumn("Negotiation", 1),
      })
    );
    expect(negotiation.getByText("Difference engine")).toBeInTheDocument();
    // The column's total, and the card's own amount.
    expect(negotiation.getAllByText(formatCurrency(50_000))).toHaveLength(2);
    expect(
      negotiation.getByText(
        `${formatCurrencyShort(37_500)} weighted · ${formatPercent(0.75)}`
      )
    ).toBeInTheDocument();
    const proposal = within(
      screen.getByRole("region", {
        name: pipelineBoardColumn("Proposal", 1),
      })
    );
    expect(proposal.getByText("Overdue")).toBeInTheDocument();
    // Won deals are not on the board.
    expect(screen.queryByText("Bombe maintenance")).not.toBeInTheDocument();
  });

  it("moves a deal to Won, stamping the day it closed", async () => {
    const { dataApi } = seedCrm();
    await renderApp({ to: "/pipeline" });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Actions for Difference engine",
      })
    );
    await userEvent.click(
      await screen.findByRole("menuitem", {
        name: `Move to Won`,
      })
    );
    await waitFor(() =>
      expect(
        dataApi
          .records(LAYOUTS.deals)
          .find((record) => record.fieldData.ID === "D-1")?.fieldData
      ).toMatchObject({ Date_Closed: "10/05/2026", Stage: "Won" })
    );
    expect(
      await screen.findByText(dealsMoved("Difference engine", "Won"))
    ).toBeInTheDocument();
  });

  it("creates a deal for a chosen contact", async () => {
    const { dataApi } = seedCrm();
    await renderApp({ to: "/pipeline" });
    await userEvent.click(
      await screen.findByRole("button", { name: "New deal" })
    );
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Add deal" }));
    expect(
      dialog.getByText("Choose who the deal is with.")
    ).toBeInTheDocument();

    await userEvent.type(
      dialog.getByLabelText(/^Deal/u),
      "Codebreaking course"
    );
    await userEvent.type(
      dialog.getByLabelText("Amount"),
      formatCurrency(12_000)
    );
    expect(
      dialog.getByText(
        `${formatPercent(0.1)} likely · ${formatCurrency(1200)} weighted`
      )
    ).toBeInTheDocument();
    await userEvent.click(
      dialog.getByRole("combobox", {
        name: /Contact/u,
      })
    );
    await userEvent.type(
      await screen.findByPlaceholderText("Search contacts…"),
      "alan"
    );
    await userEvent.click(
      await screen.findByRole("option", {
        name: new RegExp(shown("Alan Turing"), "u"),
      })
    );
    await userEvent.click(dialog.getByRole("button", { name: "Add deal" }));
    await waitFor(() => expect(dataApi.records(LAYOUTS.deals)).toHaveLength(4));
    expect(dataApi.records(LAYOUTS.deals).at(-1)?.fieldData).toMatchObject({
      Amount: 12_000,
      // An open deal has no close date.
      Date_Closed: "",
      ID_Contact: "C-3",
      Name: "Codebreaking course",
      Stage: "Lead",
    });
  });

  it("unlinks a deal's activities before deleting it", async () => {
    const { dataApi } = seedCrm();
    await renderApp({ to: "/pipeline" });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Actions for Difference engine",
      })
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Delete" })
    );
    const confirm = within(await screen.findByRole("alertdialog"));
    await userEvent.click(confirm.getByRole("button", { name: "Delete deal" }));
    await waitFor(() => expect(dataApi.records(LAYOUTS.deals)).toHaveLength(2));
    expect(
      dataApi
        .records(LAYOUTS.activities)
        .find((record) => record.fieldData.ID === "A-1")?.fieldData.ID_Deal
    ).toBe("");
  });

  it("lists won and lost deals, most recently closed first", async () => {
    seedCrm();
    await renderApp({ search: { view: "closed" }, to: "/pipeline" });
    expect(await screen.findByText("Bombe maintenance")).toBeInTheDocument();
    expect(screen.getByText("1–1 of 1 deals")).toBeInTheDocument();
  });
});

describe("activities", () => {
  it("lists dated plans first and undated ones under Someday", async () => {
    seedCrm();
    await renderApp({ to: "/activities" });
    expect(
      await screen.findByText("Chase the signed proposal")
    ).toBeInTheDocument();
    const someday = within(
      await screen.findByRole("region", { name: "Someday" })
    );
    expect(someday.getByText("Send the annual report")).toBeInTheDocument();
  });

  it("filters to overdue plans", async () => {
    seedCrm();
    await renderApp({ to: "/activities" });
    await screen.findByText("Chase the signed proposal");
    await userEvent.click(screen.getByRole("radio", { name: "Overdue" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("region", { name: "Someday" })
      ).not.toBeInTheDocument()
    );
    await waitFor(() =>
      expect(
        findsOn(LAYOUTS.activities).flatMap((request) => request.query ?? [])
      ).toContainEqual({ Date_Activity: "<10/05/2026", Done: "0" })
    );
    expect(screen.getByText("Chase the signed proposal")).toBeInTheDocument();
  });

  it("shows history newest first", async () => {
    seedCrm();
    await renderApp({ search: { view: "done" }, to: "/activities" });
    await screen.findByText("Kick-off call");
    await screen.findByText("Intro email");
    const text = document.body.textContent ?? "";
    expect(text.indexOf("Kick-off call")).toBeLessThan(
      text.indexOf("Intro email")
    );
  });
});

describe("companies", () => {
  it("summarises each company from its contacts", async () => {
    seedCrm();
    await renderApp({ to: "/companies" });
    const link = await screen.findByRole("link", {
      name: "Analytical Engines",
    });
    const row = within(link.closest("tr") as HTMLElement);
    expect(row.getByText(formatCurrencyShort(50_000))).toBeInTheDocument();
    expect(row.getByText("1 deal")).toBeInTheDocument();
    expect(screen.getByText("1–3 of 3 companies")).toBeInTheDocument();
  });

  it("renames a company on every contact there", async () => {
    const { dataApi } = seedCrm();
    const { router } = await renderApp({
      params: { company: "US Navy" },
      to: "/companies/$company",
    });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Rename",
      })
    );
    const dialog = within(await screen.findByRole("dialog"));
    const name = dialog.getByLabelText("Company name");
    await userEvent.clear(name);
    await userEvent.type(name, "United States Navy");
    await userEvent.click(dialog.getByRole("button", { name: "Rename" }));
    await waitFor(() =>
      expect(column(dataApi, LAYOUTS.contacts, "Company")).toContain(
        "United States Navy"
      )
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        "/companies/United States Navy"
      )
    );
  });

  it("keeps a company's history across a rename", async () => {
    seedCrm({
      activities: [
        ...DEFAULT_ACTIVITIES,
        activity({
          Date_Activity: "10/02/2026",
          Date_Completed: "10/02/2026",
          ID: "A-9",
          ID_Contact: "C-2",
          Subject: "Licence call",
          Type: "Call",
        }),
      ],
    });
    await renderApp({
      params: { company: "US Navy" },
      to: "/companies/$company",
    });
    expect(await screen.findByText("Licence call")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Rename" }));
    const dialog = within(await screen.findByRole("dialog"));
    const name = dialog.getByLabelText("Company name");
    await userEvent.clear(name);
    await userEvent.type(name, "United States Navy");
    // FileMaker answers the new page before the rename, as it would live.
    mockDevServer.hold();
    await userEvent.click(dialog.getByRole("button", { name: "Rename" }));
    mockDevServer.release();
    expect(
      await screen.findByText("Renamed to United States Navy")
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText("Licence call")).toBeInTheDocument()
    );
  });
});

describe("command palette", () => {
  it("opens with ⌘K and jumps to a contact found in FileMaker", async () => {
    seedCrm();
    const { router } = await renderApp();
    await screen.findByRole("heading", {
      level: 1,
      name: "Dashboard",
    });
    await userEvent.keyboard("{Meta>}k{/Meta}");
    const palette = within(await screen.findByRole("dialog"));
    await userEvent.type(
      palette.getByPlaceholderText(
        "Search people, companies, deals and pages…"
      ),
      "turing"
    );
    await userEvent.click(
      await palette.findByRole("option", {
        name: new RegExp(shown("Alan Turing"), "u"),
      })
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/contacts/3")
    );
  });

  it("starts a task from the palette", async () => {
    seedCrm();
    await renderApp();
    await screen.findByRole("heading", {
      level: 1,
      name: "Dashboard",
    });
    await userEvent.keyboard("{Control>}k{/Control}");
    const palette = within(await screen.findByRole("dialog"));
    await userEvent.click(
      palette.getByRole("option", { name: "Plan a follow-up" })
    );
    expect(
      await screen.findByRole("heading", {
        name: "Plan a follow-up",
      })
    ).toBeInTheDocument();
  });
});
