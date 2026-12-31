import { drawText, measureText } from "../../engine/gfx";
import { SCREEN_W } from "../../engine/screen";
import { cover } from "./cover";
import { type Board, type Cell, type Match, type Unit, distance } from "./types";

/** Origen vertical del tablero táctico: 16x9 casillas de 16 px desde y=32. */
const BOARD_X = 0;
const BOARD_Y = 32;
const TILE = 16;

/** Distancia máxima a un rival que no apunta a la unidad para considerar su cobertura. */
export const SHELTER_RADIUS = 4;

export const SHELTER_BG = "#101828";
export const SHELTER_COLOR = "#9fe8ff";
export const SHELTER_TEXT = "#ffffff";

const BADGE_PAD = 1;
const BADGE_GAP = 1;
const BADGE_H = 12;
const SHIELD_W = 7;
const SHIELD_ROWS = [
  "0111110",
  "1111111",
  "1111111",
  "1111111",
  "1111111",
  "0111110",
  "0011100",
  "0001000",
] as const;

function alive(u: Unit): boolean {
  return Number.isFinite(u.hp) && u.hp > 0;
}

function inside(board: Board, cell: Cell): boolean {
  return (
    cell.x >= board.left &&
    cell.x < board.left + board.width &&
    cell.y >= board.top &&
    cell.y < board.top + board.height
  );
}

function directedAt(m: Match, enemy: Unit, target: Unit): boolean {
  return m.intents.some(
    (intent) =>
      intent.target !== null && intent.actor === enemy.key && intent.target === target.key,
  );
}

/**
 * Fracción de protección de `unit` frente a rivales vivos: un rival que la
 * apunta con una intención directa o que está a <= `SHELTER_RADIUS`. Toma la
 * mayor cobertura entre todos los rivales que cumplan; si ninguno queda
 * cubierto devuelve 0. No muta la partida.
 */
function protection(m: Match, unit: Unit): number {
  let best = 0;
  for (const enemy of m.units) {
    if (enemy.side !== "enemy" || !alive(enemy)) continue;
    const relevant = directedAt(m, enemy, unit) || distance(enemy, unit) <= SHELTER_RADIUS;
    if (!relevant) continue;
    const amount = cover(m.board, enemy, unit);
    if (!(amount > 0)) continue;
    best = Math.max(best, Math.min(1, amount));
  }
  return best;
}

function drawShield(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = SHELTER_COLOR;
  for (const [row, pixels] of SHIELD_ROWS.entries()) {
    for (const [col, pixel] of Array.from(pixels).entries()) {
      if (pixel === "1") ctx.fillRect(x + col, y + row, 1, 1);
    }
  }
}

function drawBadge(ctx: CanvasRenderingContext2D, m: Match, unit: Unit, value: number): void {
  const percent = Math.max(1, Math.round(value * 100));
  const label = `${percent}%`;
  const width = BADGE_PAD + SHIELD_W + BADGE_GAP + measureText(label) + BADGE_PAD;
  const cellX = BOARD_X + (unit.x - m.board.left) * TILE;
  const cellY = BOARD_Y + (unit.y - m.board.top) * TILE;
  const x = Math.max(0, Math.min(cellX + 1, SCREEN_W - width));
  const y = cellY + 1;

  ctx.fillStyle = SHELTER_BG;
  ctx.fillRect(x, y, width, BADGE_H);
  drawShield(ctx, x + BADGE_PAD, y + 1);
  drawText(ctx, label, {
    x: x + BADGE_PAD + SHIELD_W + BADGE_GAP,
    y,
    color: SHELTER_TEXT,
    shadow: null,
  });
}

/**
 * Dibuja sobre el tablero (origen x=0, y=32; casillas de 16 px) un pequeño
 * escudo con el porcentaje de protección en la esquina superior izquierda de
 * cada unidad aliada viva con cobertura > 0 frente a un rival vivo que la
 * apunta con una intención directa o que está a <= `SHELTER_RADIUS`. Las
 * unidades caídas, los rivales muertos, las casillas fuera del tablero y los
 * rivales lejanos que no apuntan no reciben insignia. Solo lee `m`, no muta la
 * partida ni usa azar.
 */
export function drawShelter(ctx: CanvasRenderingContext2D, m: Match): void {
  for (const unit of m.units) {
    if (unit.side !== "party" || !alive(unit)) continue;
    if (!inside(m.board, unit)) continue;
    const value = protection(m, unit);
    if (value > 0) drawBadge(ctx, m, unit, value);
  }
}
