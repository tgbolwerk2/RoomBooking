import { describe, expect, it } from "vitest";

import {
  compareBoardOrder,
  MIN_POSITION_GAP,
  moveItem,
  POSITION_STEP,
  positionOf,
  positionsAfterMove,
} from "@/features/deals/board-order";

const deal = (
  ID: string,
  BoardPosition: string | number = "",
  closeIso = "",
  Name = ID
) => ({ BoardPosition, ID, Name, closeIso });

const positions = (entries: [string, number | undefined][]) => new Map(entries);

describe("board order", () => {
  it("reads a position, treating empty and junk as none", () => {
    expect(positionOf({ BoardPosition: 1500 })).toBe(1500);
    expect(positionOf({ BoardPosition: "2500.5" })).toBe(2500.5);
    expect(positionOf({ BoardPosition: "" })).toBeUndefined();
    expect(positionOf({ BoardPosition: "abc" })).toBeUndefined();
    expect(positionOf({})).toBeUndefined();
  });

  it("puts positioned deals first, the rest by close date then name", () => {
    const sorted = [
      deal("late", "", "2026-12-01"),
      deal("second", 2000),
      deal("undated", ""),
      deal("first", 1000),
      deal("soon-b", "", "2026-10-10", "B"),
      deal("soon-a", "", "2026-10-10", "A"),
    ].toSorted(compareBoardOrder);
    expect(sorted.map((item) => item.ID)).toEqual([
      "first",
      "second",
      "soon-a",
      "soon-b",
      "late",
      "undated",
    ]);
  });

  it("gives a card dropped between two others their midpoint, alone", () => {
    expect(
      positionsAfterMove(
        ["a", "moved", "b"],
        "moved",
        positions([
          ["a", 1000],
          ["b", 2000],
          ["moved", 5000],
        ])
      )
    ).toEqual([{ id: "moved", position: 1500 }]);
  });

  it("puts a card a step before the first or after the last", () => {
    const known = positions([
      ["a", 1000],
      ["b", 2000],
      ["moved", 9000],
    ]);
    expect(positionsAfterMove(["moved", "a", "b"], "moved", known)).toEqual([
      { id: "moved", position: 1000 - POSITION_STEP },
    ]);
    expect(positionsAfterMove(["a", "b", "moved"], "moved", known)).toEqual([
      { id: "moved", position: 2000 + POSITION_STEP },
    ]);
    expect(
      positionsAfterMove(["moved"], "moved", positions([["moved", 7]]))
    ).toEqual([{ id: "moved", position: POSITION_STEP }]);
  });

  it("renumbers the column when a neighbour has no position yet", () => {
    expect(
      positionsAfterMove(
        ["a", "moved", "b"],
        "moved",
        positions([
          ["a", POSITION_STEP],
          ["b", undefined],
          ["moved", undefined],
        ])
      )
    ).toEqual([
      // `a` already sits at the first step, so it is not rewritten.
      { id: "moved", position: 2 * POSITION_STEP },
      { id: "b", position: 3 * POSITION_STEP },
    ]);
  });

  it("renumbers when two positions are too close to split", () => {
    const updates = positionsAfterMove(
      ["a", "moved", "b"],
      "moved",
      positions([
        ["a", 1000],
        ["b", 1000 + MIN_POSITION_GAP / 2],
        ["moved", 4000],
      ])
    );
    expect(updates.map((update) => update.id)).toEqual(["moved", "b"]);
    expect(updates.find((update) => update.id === "b")?.position).toBe(
      3 * POSITION_STEP
    );
  });

  it("moves one item within a list", () => {
    expect(moveItem(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    expect(moveItem(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
  });
});
