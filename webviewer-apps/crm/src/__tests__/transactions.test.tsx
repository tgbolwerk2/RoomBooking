import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { SAVE_SCRIPT } from "@/data/save-changes";
import type { Change } from "@/data/save-changes";
import {
  loadSampleData,
  SAMPLE_SCRIPT,
} from "@/features/sample-data/load-sample-data";
import { freezeScenarioClock } from "@/test/clock";
import {
  column,
  contact,
  DEFAULT_CONTACTS,
  DEFAULT_EMAILS,
  DEFAULT_PHONES,
  LAYOUTS,
  seedCrm,
  shown,
} from "@/test/crm-scenario";
import { mockDevServer } from "@/test/mock-dev-server";
import { renderApp } from "@/test/render-app";

/**
 * Every write is one call to `Save CRM Changes`, which FileMaker applies as
 * one transaction: all of it is saved, or none of it. The mock script undoes
 * a whole batch when any change in it fails, as the real one does.
 */

freezeScenarioClock();

const saves = () =>
  mockDevServer
    .callsTo(SAVE_SCRIPT)
    .map((call) => (JSON.parse(call.param) as { changes: Change[] }).changes);

/** Data API writes the app sent itself, bypassing the transaction. */
const directWrites = () =>
  mockDevServer
    .callsTo("ADK_execute_data_api")
    .flatMap(
      (call) =>
        (JSON.parse(call.param) as { requests: { action?: string }[] }).requests
    )
    .filter((request) => request.action && request.action !== "read");

const addKatherine = async () => {
  await renderApp({ to: "/contacts" });
  await userEvent.click(
    await screen.findByRole("button", { name: "New contact" })
  );
  const dialog = within(await screen.findByRole("dialog"));
  await userEvent.type(dialog.getByLabelText("First name"), "Katherine");
  await userEvent.type(dialog.getByLabelText("Last name"), "Johnson");
  await userEvent.type(dialog.getByLabelText("Email"), "kj@nasa.example");
  await userEvent.type(dialog.getByLabelText("Phone"), "555 0199");
  await userEvent.click(dialog.getByRole("button", { name: "Add contact" }));
};

describe("one transaction per write", () => {
  it("adds a contact with its email and phone in one call, linked by ref", async () => {
    seedCrm();
    await addKatherine();
    // The heading may carry an honorific after the name (様, 님).
    await screen.findByRole("heading", {
      level: 1,
      name: new RegExp(`^${shown("Katherine Johnson")}`, "u"),
    });
    expect(saves()).toEqual([
      [
        expect.objectContaining({
          action: "create",
          ref: "contact",
          table: "Contacts",
        }),
        expect.objectContaining({
          links: { ForeignKey: "contact" },
          table: "Email Addresses",
        }),
        expect.objectContaining({
          links: { ForeignKey: "contact" },
          table: "Phone Numbers",
        }),
      ],
    ]);
    expect(directWrites()).toEqual([]);
  });

  it("saves none of a new contact when its phone is refused", async () => {
    const { dataApi } = seedCrm();
    // The contact and the email go through; the phone, third, is refused.
    dataApi.failNext("create", "Phone number refused", { after: 2 });
    await addKatherine();
    expect(
      await screen.findByText("Couldn’t add the contact")
    ).toBeInTheDocument();
    expect(
      screen.getByText("FileMaker’s validation refused a value.")
    ).toBeInTheDocument();
    expect(dataApi.records(LAYOUTS.contacts)).toHaveLength(
      DEFAULT_CONTACTS.length
    );
    expect(dataApi.records(LAYOUTS.emails)).toHaveLength(DEFAULT_EMAILS.length);
    expect(dataApi.records(LAYOUTS.phones)).toHaveLength(DEFAULT_PHONES.length);
    await waitFor(() =>
      expect(
        screen.queryByRole("link", { name: shown("Katherine Johnson") })
      ).not.toBeInTheDocument()
    );
  });

  it("renames a company on all its contacts, or on none", async () => {
    const { dataApi } = seedCrm({
      contacts: [
        ...DEFAULT_CONTACTS,
        contact({
          Company: "US Navy",
          "First Name": "Mary",
          "Last Name": "Hawes",
          PrimaryKey: "C-4",
        }),
      ],
    });
    await renderApp({
      params: { company: "US Navy" },
      to: "/companies/$company",
    });
    // The first contact moves; the second is locked by someone else.
    dataApi.failNext("update", "Record is in use by another user", {
      after: 1,
      code: 301,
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
    expect(
      await screen.findByText(
        "Someone is editing this record in FileMaker; try again once they have finished."
      )
    ).toBeInTheDocument();
    expect(saves().at(-1)).toHaveLength(2);
    expect(column(dataApi, LAYOUTS.contacts, "Company")).not.toContain(
      "United States Navy"
    );
  });

  it("keeps a deal's activities linked when its delete is refused", async () => {
    const { dataApi } = seedCrm();
    await renderApp({ to: "/pipeline" });
    dataApi.failNext("delete", "Record is in use by another user", {
      code: 301,
    });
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
    expect(
      await screen.findByText(
        "Someone is editing this record in FileMaker; try again once they have finished."
      )
    ).toBeInTheDocument();
    // The unlink and the delete were one batch, so the unlink is undone too.
    const [batch] = saves();
    expect(batch?.map((change) => change.action)).toEqual(["update", "delete"]);
    expect(
      dataApi
        .records(LAYOUTS.activities)
        .find((record) => record.fieldData.ID === "A-1")?.fieldData.ID_Deal
    ).toBe("D-1");
    expect(await screen.findByText("Difference engine")).toBeInTheDocument();
  });
});

const EMPTY = {
  activities: [],
  addresses: [],
  contacts: [],
  deals: [],
  emails: [],
  phones: [],
};

describe("sample data", () => {
  it("loads the whole sample in one call, linked by FileMaker's keys", async () => {
    const { dataApi } = seedCrm(EMPTY);
    const counts = await loadSampleData();
    expect(mockDevServer.callsTo(SAMPLE_SCRIPT)).toHaveLength(1);
    expect(saves()).toHaveLength(0);
    expect(counts).toEqual({
      Activity: 75,
      Addresses: 7,
      Contacts: 18,
      Deal: 17,
      "Email Addresses": 19,
      "Phone Numbers": 19,
    });
    expect(dataApi.records(LAYOUTS.contacts)).toHaveLength(18);
    expect(dataApi.records(LAYOUTS.activities)).toHaveLength(75);
    // Every link holds a key FileMaker made, never a sample ref.
    const contactKeys = new Set(
      column(dataApi, LAYOUTS.contacts, "PrimaryKey")
    );
    const dealKeys = new Set(column(dataApi, LAYOUTS.deals, "ID"));
    for (const owner of column(dataApi, LAYOUTS.phones, "ForeignKey")) {
      expect(contactKeys).toContain(owner);
    }
    for (const owner of column(dataApi, LAYOUTS.deals, "ID_Contact")) {
      expect(contactKeys).toContain(owner);
    }
    for (const linked of column(dataApi, LAYOUTS.activities, "ID_Deal")) {
      if (linked) {
        expect(dealKeys).toContain(linked);
      }
    }
    // Dates are counted from the load week's Monday, here the frozen today,
    // 10/05/2026: three days back is the Friday before.
    expect(column(dataApi, LAYOUTS.deals, "Date_ExpectedClose")).not.toContain(
      ""
    );
    expect(column(dataApi, LAYOUTS.activities, "Date_Activity")).toContain(
      "10/02/2026"
    );
  });

  it("refuses to load into a file that holds records", async () => {
    const { dataApi } = seedCrm();
    await expect(loadSampleData()).rejects.toThrow(
      /already holds CRM records/u
    );
    expect(dataApi.records(LAYOUTS.contacts)).toHaveLength(
      DEFAULT_CONTACTS.length
    );
  });
});
