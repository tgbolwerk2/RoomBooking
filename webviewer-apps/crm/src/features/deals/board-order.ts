/**
 * # Card order on the pipeline board
 *
 * Each deal's place in its stage column is `BoardPosition`, a number; lower
 * comes first. A deal with none sorts after those with one, by expected close
 * date and then name, which is how the board ordered every card before it
 * could be rearranged.
 *
 * A card dropped between two others takes the midpoint of their positions,
 * so a move rewrites only the moved deal: one record, one FileMaker
 * transaction. When a neighbour has no position yet, or two positions are too
 * close to split again, the whole column is renumbered in steps of
 * `POSITION_STEP` instead, still in one transaction.
 */

export const POSITION_STEP = 1000;

/** Below this gap, a midpoint is no longer worth taking: renumber. */
export const MIN_POSITION_GAP = 1e-6;

export interface Orderable {
  ID: string;
  BoardPosition?: string | number;
  closeIso: string;
  Name: string;
}

/** A deal's position, or undefined when it has none. */
export const positionOf = (deal: Pick<Orderable, "BoardPosition">) => {
  const value = deal.BoardPosition;
  if (value === undefined || value === "") {
    return;
  }
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
};

/** The board's order: positioned deals first, then by close date and name. */
export const compareBoardOrder = (left: Orderable, right: Orderable) => {
  const a = positionOf(left);
  const b = positionOf(right);
  if (a !== undefined && b !== undefined && a !== b) {
    return a - b;
  }
  if (a !== undefined && b === undefined) {
    return -1;
  }
  if (a === undefined && b !== undefined) {
    return 1;
  }
  // Undated deals last, as before.
  const closeA = left.closeIso || "9999";
  const closeB = right.closeIso || "9999";
  if (closeA !== closeB) {
    return closeA < closeB ? -1 : 1;
  }
  return left.Name.localeCompare(right.Name);
};

export interface PositionUpdate {
  id: string;
  position: number;
}

/** Every deal in `ids` at `POSITION_STEP` intervals; only the ones that change. */
const renumber = (
  ids: readonly string[],
  positions: ReadonlyMap<string, number | undefined>
): PositionUpdate[] =>
  ids.flatMap((id, index) => {
    const position = (index + 1) * POSITION_STEP;
    return positions.get(id) === position ? [] : [{ id, position }];
  });

/**
 * The positions to save once `movedId` sits where it does in `ids`, a stage
 * column in its new order. `positions` holds each deal's current position.
 */
export const positionsAfterMove = (
  ids: readonly string[],
  movedId: string,
  positions: ReadonlyMap<string, number | undefined>
): PositionUpdate[] => {
  const index = ids.indexOf(movedId);
  if (index === -1) {
    return [];
  }
  const others = ids.filter((id) => id !== movedId);
  if (others.some((id) => positions.get(id) === undefined)) {
    return renumber(ids, positions);
  }
  const before = index > 0 ? positions.get(ids[index - 1] ?? "") : undefined;
  const after =
    index < ids.length - 1 ? positions.get(ids[index + 1] ?? "") : undefined;
  if (before !== undefined && after !== undefined) {
    if (after - before < MIN_POSITION_GAP) {
      return renumber(ids, positions);
    }
    return [{ id: movedId, position: (before + after) / 2 }];
  }
  if (before !== undefined) {
    return [{ id: movedId, position: before + POSITION_STEP }];
  }
  if (after !== undefined) {
    return [{ id: movedId, position: after - POSITION_STEP }];
  }
  return [{ id: movedId, position: POSITION_STEP }];
};

/** `ids` with the item at `from` moved to `to`. */
export const moveItem = <T>(items: readonly T[], from: number, to: number) => {
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) {
    next.splice(to, 0, item);
  }
  return next;
};
