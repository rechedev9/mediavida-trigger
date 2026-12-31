import { ray } from "./sight";
import type { Board, Cell } from "./types";

/** Fracción de daño que evita una mesa interpuesta en un ataque directo. */
export const COVER_REDUCTION = 0.35;

function inside(board: Board, cell: Cell): boolean {
  return (
    cell.x >= board.left &&
    cell.x < board.left + board.width &&
    cell.y >= board.top &&
    cell.y < board.top + board.height
  );
}

/**
 * Fracción de daño que reduce un ataque directo de `from` a `to`: 0.35 si una
 * mesa se interpone entre ambos y 0 en cualquier otro caso. Usa el rayo de
 * visibilidad para que la cobertura sea simétrica; varias mesas no acumulan y
 * el flanqueo se resuelve fuera de esta función.
 */
export function cover(board: Board, from: Cell, to: Cell): number {
  if (!inside(board, from) || !inside(board, to)) return 0;
  if (from.x === to.x && from.y === to.y) return 0;
  for (const cell of ray(from, to)) {
    if (inside(board, cell) && board.terrain(cell) === "table") return COVER_REDUCTION;
  }
  return 0;
}
