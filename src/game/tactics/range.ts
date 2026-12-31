import { visible } from "./sight";
import { distance, type Board, type Cell } from "./types";

/**
 * True when `b` is at most `range` Manhattan cells from `a` and line of sight
 * between both cells is clear. Height bonuses are not applied here: the caller
 * adds them to `range` before checking reach.
 */
export function inRange(board: Board, a: Cell, b: Cell, range: number): boolean {
  if (!Number.isFinite(range) || range < 0) return false;
  return distance(a, b) <= range && visible(board, a, b);
}
