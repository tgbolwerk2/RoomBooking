import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { COMPANY_PAGE_SCRIPT, CONTACT_PAGE_SCRIPT } from "@/data/page-loads";
import { RECORDS_SCRIPT } from "@/data/records";
import { DASHBOARD_SCRIPT } from "@/features/dashboard/api";
import { freezeScenarioClock } from "@/test/clock";
import { LAYOUTS, seedCrm, shown } from "@/test/crm-scenario";
import { mockDevServer } from "@/test/mock-dev-server";
import { renderApp } from "@/test/render-app";

const countText = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const pipelineBoardColumn = (stage: string, n: number) =>
  `${stage}: ${countText(n, "deal", "deals")}`;

const dealsMoved = (name: string, stage: string) => `${name} moved to ${stage}`;

/**
 * The collections' promises: an edit shows before FileMaker answers, a
 * refused edit comes back with a reason, pages already loaded open from
 * memory, and a write costs one call with no refetch behind it.
 */

freezeScenarioClock();

/** Scripts that read whole pages or tables, which no write should repeat. */
const READ_SCRIPTS = [RECORDS_SCRIPT, CONTACT_PAGE_SCRIPT, COMPANY_PAGE_SCRIPT];

const reads = () =>
  READ_SCRIPTS.flatMap((script) => mockDevServer.callsTo(script)).length;

const skeletons = () => document.querySelectorAll("[data-slot=skeleton]");

/** Wait until nothing is loading and FileMaker has gone quiet. */
const settle = async () => {
  await waitFor(() => expect(skeletons()).toHaveLength(0));
  let count = -1;
  await waitFor(
    () => {
      const now = mockDevServer.calls.length;
      const quiet = now === count;
      count = now;
      expect(quiet).toBe(true);
    },
    { interval: 50 }
  );
};

const openContact = async (recordId: string) =>
  await renderApp({ params: { recordId }, to: "/contacts/$recordId" });

const tickOff = async () =>
  await userEvent.click(
    await screen.findByRole("checkbox", {
      name: "Mark Chase the signed proposal done",
    })
  );

const moveToWon = async () => {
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
};

describe("optimistic writes", () => {
  it("shows a ticked-off follow-up as done before FileMaker answers", async () => {
    const { dataApi } = seedCrm();
    await openContact("2");
    await settle();
    mockDevServer.hold();
    await tickOff();
    // FileMaker has the update but has not answered it, and the follow-up
    // already shows as done: history has no checkbox.
    await waitFor(() =>
      expect(
        screen.queryByRole("checkbox", {
          name: "Mark Chase the signed proposal done",
        })
      ).not.toBeInTheDocument()
    );
    expect(screen.getByText("Chase the signed proposal")).toBeInTheDocument();
    expect(
      dataApi
        .records(LAYOUTS.activities)
        .find((record) => record.fieldData.ID === "A-2")?.fieldData.Done
    ).toBe(0);
    mockDevServer.release();
    expect(await screen.findByText("Marked done")).toBeInTheDocument();
  });

  it("moves a deal on the board before FileMaker answers", async () => {
    seedCrm();
    await renderApp({ to: "/pipeline" });
    await settle();
    mockDevServer.hold();
    await moveToWon();
    // Won deals leave the board.
    expect(screen.queryByText("Difference engine")).not.toBeInTheDocument();
    expect(
      screen.getByRole("region", {
        name: pipelineBoardColumn("Negotiation", 0),
      })
    ).toBeInTheDocument();
    mockDevServer.release();
    expect(
      await screen.findByText(dealsMoved("Difference engine", "Won"))
    ).toBeInTheDocument();
  });

  it("puts a refused edit back and says why", async () => {
    const { dataApi } = seedCrm();
    await openContact("2");
    await settle();
    dataApi.failNext("update", "Record is in use by another user", {
      code: 301,
    });
    await tickOff();
    expect(
      await screen.findByText("Couldn’t update the activity")
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Someone is editing this record in FileMaker; try again once they have finished."
      )
    ).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", {
        name: "Mark Chase the signed proposal done",
      })
    ).not.toBeChecked();
  });

  it("puts a refused deal move back on the board", async () => {
    const { dataApi } = seedCrm();
    await renderApp({ to: "/pipeline" });
    await settle();
    dataApi.failNext("update", "Record is in use by another user", {
      code: 301,
    });
    await moveToWon();
    expect(
      await screen.findByText(
        "Someone is editing this record in FileMaker; try again once they have finished."
      )
    ).toBeInTheDocument();
    const negotiation = within(
      screen.getByRole("region", {
        name: pipelineBoardColumn("Negotiation", 1),
      })
    );
    expect(negotiation.getByText("Difference engine")).toBeInTheDocument();
  });
});

describe("navigation from memory", () => {
  it("opens pages already loaded with no call and no loading state", async () => {
    seedCrm();
    const { router } = await renderApp();
    await settle();
    await router.navigate({
      params: { recordId: "1" },
      to: "/contacts/$recordId",
    });
    await screen.findByText("Kick-off call");
    await settle();
    await router.navigate({ to: "/pipeline" });
    await settle();
    const before = mockDevServer.calls.length;
    const visits = [
      { to: "/" },
      { to: "/contacts" },
      { params: { recordId: "1" }, to: "/contacts/$recordId" },
      { to: "/pipeline" },
      { to: "/companies" },
      { to: "/" },
    ] as const;
    // One after another, as a person clicks: each page is there at once,
    // with nothing loading at any point.
    for (const visit of visits) {
      // Sequential on purpose: each visit follows the last.
      // oxlint-disable-next-line no-await-in-loop
      await router.navigate(visit);
      expect(skeletons()).toHaveLength(0);
    }
    await screen.findByText("Needs attention");
    expect(mockDevServer.calls.slice(before)).toEqual([]);
  });
});

describe("calls per write", () => {
  it("starts with one read for every table and one for the dashboard", async () => {
    seedCrm();
    await renderApp();
    await settle();
    expect(mockDevServer.callsTo(RECORDS_SCRIPT)).toHaveLength(1);
    expect(mockDevServer.callsTo(DASHBOARD_SCRIPT)).toHaveLength(1);
    expect(mockDevServer.callsTo("ADK_execute_data_api")).toHaveLength(0);
    expect(mockDevServer.callsTo("ADK_execute_sql")).toHaveLength(0);
  });

  it("ticks off a follow-up in one call, and reads nothing again", async () => {
    seedCrm();
    await openContact("2");
    await settle();
    const before = mockDevServer.calls.length;
    const readsBefore = reads();
    await tickOff();
    await screen.findByText("Marked done");
    await settle();
    expect(mockDevServer.calls.slice(before)).toHaveLength(1);
    expect(reads()).toBe(readsBefore);
  });

  it("moves a deal in one call, and reads nothing again", async () => {
    seedCrm();
    await renderApp({ to: "/pipeline" });
    await settle();
    const before = mockDevServer.calls.length;
    await moveToWon();
    await screen.findByText(dealsMoved("Difference engine", "Won"));
    await settle();
    expect(mockDevServer.calls.slice(before)).toHaveLength(1);
    expect(reads()).toBe(1);
  });

  it("edits a phone number in one call", async () => {
    seedCrm();
    await openContact("1");
    await settle();
    const before = mockDevServer.calls.length;
    const phones = within(
      screen.getByRole("region", { name: "Phone numbers" })
    );
    await userEvent.click(
      phones.getByRole("button", {
        name: `Edit phone (555) 010-0101`,
      })
    );
    const field = phones.getByLabelText("Phone");
    await userEvent.clear(field);
    await userEvent.type(field, "555 0199");
    await userEvent.click(phones.getByRole("button", { name: "Save" }));
    expect(await phones.findByText("555 0199")).toBeInTheDocument();
    await settle();
    expect(mockDevServer.calls.slice(before)).toHaveLength(1);
    expect(reads()).toBe(2);
  });

  it("deletes a contact and all it owns without reloading anything", async () => {
    seedCrm();
    const { router } = await openContact("1");
    await settle();
    const readsBefore = reads();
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
    const before = mockDevServer.calls.length;
    await userEvent.click(
      within(await screen.findByRole("alertdialog")).getByRole("button", {
        name: "Delete contact",
      })
    );
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/contacts")
    );
    // Ada is gone from the list at once.
    expect(
      screen.queryByRole("link", { name: shown("Ada Lovelace") })
    ).not.toBeInTheDocument();
    await screen.findByText(`${shown("Ada Lovelace")} deleted`);
    await settle();
    // FileMaker batches the deletes into as few calls as it can.
    expect(mockDevServer.calls.slice(before).length).toBeLessThanOrEqual(2);
    expect(reads()).toBe(readsBefore);
  });
});
