import type { Board, Cell } from "./types";

const ELEVATED_TERRAIN = "stage";

function inBounds(board: Board, cell: Cell): boolean {
  return (
    cell.x >= board.left &&
    cell.x < board.left + board.width &&
    cell.y >= board.top &&
    cell.y < board.top + board.height
  );
}

function elevation(board: Board, cell: Cell): number {
  return board.terrain(cell) === ELEVATED_TERRAIN ? 1 : 0;
}

/**
 * Extra attack range for a shot from `from` to `to`.
 * Elevated terrain grants +1 range downhill or across level ground.
 * Leaving the elevation removes the bonus; out-of-bounds cells and walls
 * never grant or receive it. Line of sight and pathing are resolved elsewhere.
 */
export function rangeBonus(board: Board, from: Cell, to: Cell): number {
  if (!inBounds(board, from) || !inBounds(board, to)) return 0;
  if (board.terrain(from) === "wall" || board.terrain(to) === "wall") return 0;
  const high = elevation(board, from);
  const low = elevation(board, to);
  return high > low ? 1 : 0;
}
