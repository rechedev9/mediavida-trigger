import type { Board, Cell, Device, Match, Unit } from "./types";
import { distance } from "./types";

function inside(board: Board, p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

/** Left (0) or right (1) half of the board. A power strip only serves its own half. */
function half(board: Board, p: Cell): 0 | 1 {
  return p.x < board.left + board.width / 2 ? 0 : 1;
}

/**
 * Whether the cell has power right now. Every row starts powered; an off power
 * strip cuts only its own row in its own half of the board. Restoring the strip
 * brings the effect back. Cells outside the board are never powered.
 */
export function powered(m: Match, p: Cell): boolean {
  const board = m.board;
  if (!inside(board, p)) return false;
  const side = half(board, p);
  for (const d of m.devices) {
    if (d.kind !== "power") continue;
    if (!inside(board, d)) continue;
    if (d.y !== p.y || half(board, d) !== side) continue;
    if (!d.on) return false;
  }
  return true;
}

/**
 * Cuts or restores the power of a nearby strip (`distance <= 1`) spending the
 * active unit's main action once. Rejects without mutating anything when the
 * actor is not active, cannot act, is down, the device is not a power strip of
 * this match, or it is out of reach.
 */
export function togglePower(m: Match, u: Unit, d: Device): boolean {
  if (m.order[0] !== u.key) return false;
  if (u.hp <= 0 || !u.action) return false;
  if (d.kind !== "power" || !m.devices.includes(d)) return false;
  if (distance(u, d) > 1) return false;
  u.action = false;
  d.on = !d.on;
  return true;
}
