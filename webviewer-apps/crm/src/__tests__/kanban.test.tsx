import { setTimeout as delay } from "node:timers/promises";

import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { SAVE_SCRIPT } from "@/data/save-changes";
import { STAGE_PROBABILITY, stageLabel } from "@/features/deals/stages";
import {
  formatCurrency,
  formatCurrencyShort,
  formatPercent,
} from "@/lib/format";
import { freezeScenarioClock } from "@/test/clock";
import { deal, DEFAULT_DEALS, LAYOUTS, seedCrm } from "@/test/crm-scenario";
import { mockDevServer } from "@/test/mock-dev-server";
import { renderApp } from "@/test/render-app";

const count = (n: number, one: string, many: string) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

const pipelineBoardColumn = (stage: string, n: number) =>
  `${stage}: ${count(n, "deal", "deals")}`;

const dealsMoved = (name: string, stage: string) => `${name} moved to ${stage}`;

const saves = () =>
  mockDevServer
    .callsTo(SAVE_SCRIPT)
    .map(
      (call) =>
        (JSON.parse(call.param) as { changes: Record<string, unknown>[] })
          .changes
    );

/**
 * The pipeline board: dragging a card writes to FileMaker in one transaction,
 * and a deal edited from its card's menu moves on the board at once.
 */

freezeScenarioClock();

// jsdom has no PointerEvent; dnd-kit's pointer sensor needs one.
if (window.PointerEvent === undefined) {
  class PointerEventStub extends MouseEvent {
    readonly isPrimary: boolean;
    readonly pointerId: number;

    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init);
      this.isPrimary = init.isPrimary ?? true;
      this.pointerId = init.pointerId ?? 1;
    }
  }
  window.PointerEvent = PointerEventStub as unknown as typeof PointerEvent;
}

const STAGES = ["Lead", "Qualified", "Proposal", "Negotiation"];

const box = (left: number, top: number, width: number, height: number) =>
  DOMRect.fromRect({ height, width, x: left, y: top });

/**
 * The start of a pipeline column's label: its stage and the separator the
 * language puts before the count ("Proposal:", "Proposition :", "已报价：").
 */
const columnStart = (stage: string) =>
  pipelineBoardColumn(stageLabel(stage), 0).split("0")[0] ?? "";

const startsWith = (text: string) =>
  new RegExp(
    `^${text.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)}`,
    "u"
  );

/**
 * jsdom lays nothing out, and dnd-kit finds drop targets by geometry, so
 * give the board a layout: four columns side by side, cards stacked in
 * each, the two close zones above.
 */
const layOutBoard = () =>
  vi
    .spyOn(Element.prototype, "getBoundingClientRect")
    .mockImplementation(function rect(this: Element) {
      const column = this.closest("section[aria-label]");
      const stage = STAGES.findIndex((name) =>
        column?.getAttribute("aria-label")?.startsWith(columnStart(name))
      );
      if (this.tagName === "SECTION" && stage !== -1) {
        return box(300 * stage, 200, 280, 1000);
      }
      if (this.tagName === "LI" && stage !== -1) {
        const row = [...(this.parentElement?.children ?? [])].indexOf(this);
        return box(300 * stage + 10, 300 + 120 * row, 260, 110);
      }
      const zone = ["Won", "Lost"].findIndex(
        (outcome) =>
          this.textContent === `Drop here to mark ${stageLabel(outcome)}`
      );
      if (zone !== -1) {
        return box(900 + 200 * zone, 100, 180, 40);
      }
      // DragOverlay measures its child list. It has the lifted card's size
      // and starting position, even though it is outside a stage column.
      if (this.tagName === "UL" && !column) {
        const name = this.querySelector("li button")?.textContent;
        const original = [...document.querySelectorAll("section li")].find(
          (card) => card.querySelector("button")?.textContent === name
        );
        if (original) {
          return original.getBoundingClientRect();
        }
      }
      return box(0, 0, 0, 0);
    });

const centre = (element: Element) => {
  const rect = element.getBoundingClientRect();
  return {
    clientX: rect.x + rect.width / 2,
    clientY: rect.y + rect.height / 2,
  };
};

const cardFor = (name: string) => {
  const card = screen.getByText(name).closest("li");
  if (!card) {
    throw new Error(`No card for ${name}`);
  }
  return card;
};

/** Press on a card, move past the drag threshold, then on to `to` and let go. */
const drag = async (name: string, to: { clientX: number; clientY: number }) => {
  const card = cardFor(name);
  const start = centre(card);
  const pointer = { button: 0, isPrimary: true, pointerId: 1 };
  fireEvent.pointerDown(card, { ...pointer, ...start });
  await act(async () => {
    fireEvent.pointerMove(document, {
      ...pointer,
      clientX: start.clientX + 10,
      clientY: start.clientY + 10,
    });
    await delay(20);
  });
  await act(async () => {
    fireEvent.pointerMove(document, { ...pointer, ...to });
    await delay(20);
  });
  await act(async () => {
    fireEvent.pointerUp(document, { ...pointer, ...to });
    await delay(20);
  });
};

// dnd-kit gives each sortable card role="button", so find the items as `li`.
const cardNames = (stage: string) =>
  [
    ...screen
      .getByRole("region", { name: startsWith(columnStart(stage)) })
      .querySelectorAll("li"),
  ].map((item) => item.querySelector("button")?.textContent);

const savedPosition = (
  dataApi: ReturnType<typeof seedCrm>["dataApi"],
  id: string
) =>
  dataApi.records(LAYOUTS.deals).find((record) => record.fieldData.ID === id)
    ?.fieldData;

/** A Proposal column of three, in saved order. */
const seedProposals = () =>
  seedCrm({
    deals: [
      ...DEFAULT_DEALS,
      deal({
        Amount: 8000,
        BoardPosition: 2000,
        ID: "D-4",
        ID_Contact: "C-3",
        Name: "Cipher training",
        Stage: "Proposal",
      }),
      deal({
        Amount: 6000,
        BoardPosition: 3000,
        ID: "D-5",
        ID_Contact: "C-1",
        Name: "Analytical notes",
        Stage: "Proposal",
      }),
    ].map((item) =>
      item.ID === "D-2" ? { ...item, BoardPosition: 1000 } : item
    ),
  });

describe("stage rollups", () => {
  it("shows each stage's value, weighted value and share of the pipeline", async () => {
    seedCrm();
    await renderApp({ to: "/pipeline" });
    const negotiation = within(
      await screen.findByRole("region", {
        name: pipelineBoardColumn("Negotiation", 1),
      })
    );
    // 50,000 of the 70,000 open.
    expect(
      negotiation.getByText(`${formatPercent(50_000 / 70_000)} of pipeline`)
    ).toBeInTheDocument();
    const weighted = 50_000 * (STAGE_PROBABILITY.Negotiation ?? 0);
    expect(
      negotiation.getByText(`${formatCurrencyShort(weighted)} weighted`, {
        exact: false,
      })
    ).toBeInTheDocument();
    const summary = screen.getByText("Weighted forecast").closest("div");
    // toHaveTextContent compares plain spaces; currencies may hold no-break ones.
    expect(summary).toHaveTextContent(
      formatCurrency(
        weighted + 20_000 * (STAGE_PROBABILITY.Proposal ?? 0)
      ).replaceAll(/[\u00A0\u202F]/gu, " ")
    );
  });
});

describe("dragging cards", () => {
  it("shows a column in its saved order", async () => {
    seedProposals();
    await renderApp({ to: "/pipeline" });
    await screen.findByText("Cipher training");
    expect(cardNames("Proposal")).toEqual([
      "Compiler licence",
      "Cipher training",
      "Analytical notes",
    ]);
  });

  it("reorders a column, saving only the moved deal's position", async () => {
    const { dataApi } = seedProposals();
    const rects = layOutBoard();
    await renderApp({ to: "/pipeline" });
    await screen.findByText("Cipher training");
    // Analytical notes, third, onto Compiler licence, first.
    await drag("Analytical notes", centre(cardFor("Compiler licence")));
    await waitFor(() =>
      expect(cardNames("Proposal")).toEqual([
        "Analytical notes",
        "Compiler licence",
        "Cipher training",
      ])
    );
    await waitFor(() =>
      expect(savedPosition(dataApi, "D-5")?.BoardPosition).toBe(0)
    );
    const [batch] = saves();
    expect(batch).toEqual([
      expect.objectContaining({
        fields: expect.objectContaining({ BoardPosition: 0 }),
        key: "D-5",
      }),
    ]);
    rects.mockRestore();
  });

  it("moves a deal into another column at the place it is dropped", async () => {
    const { dataApi } = seedProposals();
    const rects = layOutBoard();
    await renderApp({ to: "/pipeline" });
    await screen.findByText("Cipher training");
    await drag("Difference engine", centre(cardFor("Cipher training")));
    await waitFor(() =>
      expect(cardNames("Proposal")).toEqual([
        "Compiler licence",
        "Difference engine",
        "Cipher training",
        "Analytical notes",
      ])
    );
    await waitFor(() =>
      expect(savedPosition(dataApi, "D-1")).toMatchObject({
        BoardPosition: 1500,
        Stage: "Proposal",
      })
    );
    expect(saves()).toHaveLength(1);
    expect(
      await screen.findByText(dealsMoved("Difference engine", "Proposal"))
    ).toBeInTheDocument();
    rects.mockRestore();
  });

  it("closes a deal dropped on Won, stamping the day it closed", async () => {
    const { dataApi } = seedCrm();
    const rects = layOutBoard();
    await renderApp({ to: "/pipeline" });
    await screen.findByText("Difference engine");
    await drag(
      "Difference engine",
      centre(screen.getByText(`Drop here to mark Won`))
    );
    await waitFor(() =>
      expect(screen.queryByText("Difference engine")).not.toBeInTheDocument()
    );
    await waitFor(() =>
      expect(savedPosition(dataApi, "D-1")).toMatchObject({
        Date_Closed: "10/05/2026",
        Stage: "Won",
      })
    );
    rects.mockRestore();
  });

  it("moves a card up or down from its menu", async () => {
    const { dataApi } = seedProposals();
    await renderApp({ to: "/pipeline" });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Actions for Compiler licence",
      })
    );
    // The first card can only go down.
    expect(
      screen.queryByRole("menuitem", { name: "Move up" })
    ).not.toBeInTheDocument();
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Move down" })
    );
    expect(cardNames("Proposal")).toEqual([
      "Cipher training",
      "Compiler licence",
      "Analytical notes",
    ]);
    await waitFor(() =>
      expect(savedPosition(dataApi, "D-2")?.BoardPosition).toBe(2500)
    );
  });

  it("renumbers a column the first time one of its cards is moved", async () => {
    const { dataApi } = seedCrm({
      deals: [
        ...DEFAULT_DEALS,
        deal({
          Amount: 8000,
          Date_ExpectedClose: "11/01/2026",
          ID: "D-4",
          ID_Contact: "C-3",
          Name: "Cipher training",
          Stage: "Proposal",
        }),
      ],
    });
    await renderApp({ to: "/pipeline" });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Actions for Cipher training",
      })
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Move up" })
    );
    await waitFor(() =>
      expect(savedPosition(dataApi, "D-4")?.BoardPosition).toBe(1000)
    );
    expect(savedPosition(dataApi, "D-2")?.BoardPosition).toBe(2000);
    // Both positions went in one transaction.
    expect(saves()).toHaveLength(1);
    expect(saves()[0]).toHaveLength(2);
  });

  it("puts a refused reorder back", async () => {
    const { dataApi } = seedProposals();
    await renderApp({ to: "/pipeline" });
    dataApi.failNext("update", "Record is in use by another user", {
      code: 301,
    });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Actions for Compiler licence",
      })
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Move down" })
    );
    expect(
      await screen.findByText(
        "Someone is editing this record in FileMaker; try again once they have finished."
      )
    ).toBeInTheDocument();
    expect(cardNames("Proposal")).toEqual([
      "Compiler licence",
      "Cipher training",
      "Analytical notes",
    ]);
  });
});

describe("editing from the card", () => {
  it("edits a deal in the web dialog and moves its card in one save", async () => {
    seedCrm();
    await renderApp({ to: "/pipeline" });
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Actions for Difference engine",
      })
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Edit" })
    );
    const dialog = within(await screen.findByRole("dialog"));
    const name = dialog.getByRole("textbox", {
      name: /^Deal/u,
    });
    await userEvent.clear(name);
    await userEvent.type(name, "Difference engine, phase 2");
    await userEvent.click(dialog.getByRole("combobox", { name: "Stage" }));
    await userEvent.click(
      await screen.findByRole("option", { name: "Proposal" })
    );
    const before = saves().length;
    await userEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    const proposal = within(
      await screen.findByRole("region", {
        name: pipelineBoardColumn("Proposal", 2),
      })
    );
    expect(
      proposal.getByText("Difference engine, phase 2")
    ).toBeInTheDocument();
    await waitFor(() => expect(saves()).toHaveLength(before + 1));
    expect(saves().at(-1)).toEqual([
      expect.objectContaining({
        action: "update",
        fields: expect.objectContaining({
          Name: "Difference engine, phase 2",
          Stage: "Proposal",
        }),
        key: "D-1",
        table: "Deal",
      }),
    ]);
  });
});
