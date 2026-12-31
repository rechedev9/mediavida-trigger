import { measureText } from "../../engine/gfx";
import type { Cell, Match, Unit } from "./types";
import { same } from "./types";

/** Origen en pantalla del tablero táctico (16x9 casillas de 16 px). */
const BOARD_X = 0;
const BOARD_Y = 32;
const TILE = 16;

/** Ancho máximo en píxeles del aviso de fuego amigo. */
export const WARNING_MAX_WIDTH = 232;

const DANGER_FILL = "rgba(255, 70, 70, 0.28)";
const DANGER_EDGE = "#ff5a5a";
const MARK_BACK = "#181010";
const ALLY_COLOR = "#ff4d4d";
const ENEMY_COLOR = "#ffd166";

function cellKey(cell: Cell): string {
  return `${cell.x},${cell.y}`;
}

function insideBoard(m: Match, cell: Cell): boolean {
  const b = m.board;
  return (
    cell.x >= b.left && cell.x < b.left + b.width && cell.y >= b.top && cell.y < b.top + b.height
  );
}

function screenOrigin(m: Match, cell: Cell): { x: number; y: number } {
  return {
    x: BOARD_X + (cell.x - m.board.left) * TILE,
    y: BOARD_Y + (cell.y - m.board.top) * TILE,
  };
}

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function uniqueCells(m: Match, cells: readonly Cell[]): Cell[] {
  const seen = new Set<string>();
  const out: Cell[] = [];
  for (const cell of cells) {
    if (!insideBoard(m, cell)) continue;
    const key = cellKey(cell);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cell);
  }
  return out;
}

function actorSide(m: Match): Unit["side"] {
  const key = m.order[0];
  if (key === undefined) return "party";
  return m.units.find((unit) => unit.key === key)?.side ?? "party";
}

function affected(m: Match, cells: readonly Cell[]): Unit[] {
  const danger = new Set(uniqueCells(m, cells).map(cellKey));
  return m.units.filter((unit) => alive(unit) && danger.has(cellKey(unit)));
}

function drawCell(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = DANGER_FILL;
  ctx.fillRect(x, y, TILE, TILE);
  ctx.fillStyle = DANGER_EDGE;
  ctx.fillRect(x, y, TILE, 1);
  ctx.fillRect(x, y + TILE - 1, TILE, 1);
  ctx.fillRect(x, y, 1, TILE);
  ctx.fillRect(x + TILE - 1, y, 1, TILE);
}

function drawAffected(ctx: CanvasRenderingContext2D, x: number, y: number, ally: boolean): void {
  ctx.fillStyle = MARK_BACK;
  ctx.fillRect(x + 2, y + 2, 12, 12);
  ctx.fillStyle = ally ? ALLY_COLOR : ENEMY_COLOR;
  if (ally) {
    // Signo de admiración: aviso de fuego amigo.
    ctx.fillRect(x + 7, y + 4, 2, 5);
    ctx.fillRect(x + 7, y + 10, 2, 2);
  } else {
    // Rombo: rival dentro de la zona.
    ctx.fillRect(x + 7, y + 4, 2, 2);
    ctx.fillRect(x + 5, y + 6, 2, 2);
    ctx.fillRect(x + 9, y + 6, 2, 2);
    ctx.fillRect(x + 4, y + 7, 8, 2);
    ctx.fillRect(x + 5, y + 9, 2, 2);
    ctx.fillRect(x + 9, y + 9, 2, 2);
    ctx.fillRect(x + 7, y + 10, 2, 2);
  }
}

/**
 * Pinta sobre el tablero (origen x=0, y=32, casillas de 16 px en coordenadas
 * de pantalla) las casillas de peligro indicadas, ignorando las que caen fuera
 * del tablero y sin duplicar. Sobre cada unidad viva afectada dibuja una marca
 * propia: roja con «!» si es aliada del actor activo, ámbar con rombo si es
 * rival. Solo lee `m` y `cells`; no muta ni usa azar.
 */
export function drawDanger(ctx: CanvasRenderingContext2D, m: Match, cells: Cell[]): void {
  const danger = uniqueCells(m, cells);
  for (const cell of danger) {
    const { x, y } = screenOrigin(m, cell);
    drawCell(ctx, x, y);
  }
  const side = actorSide(m);
  for (const unit of m.units) {
    if (!alive(unit)) continue;
    if (!danger.some((cell) => same(cell, unit))) continue;
    const { x, y } = screenOrigin(m, unit);
    drawAffected(ctx, x, y, unit.side === side);
  }
}

function truncateWidth(text: string, maxWidth: number): string {
  if (measureText(text) <= maxWidth) return text;
  const chars = Array.from(text);
  while (chars.length > 0 && measureText(`${chars.join("")}…`) > maxWidth) chars.pop();
  return chars.length > 0 ? `${chars.join("")}…` : "";
}

/**
 * Aviso breve en español para la confirmación: nombra a los aliados vivos del
 * actor activo que caen en `cells` y, si los hay, también a los rivales
 * afectados. Las casillas fuera del tablero se ignoran, las unidades caídas no
 * cuentan y el texto nunca supera 232 px. Determinista y sin mutar `m`.
 */
export function warning(m: Match, cells: Cell[]): string {
  const targets = affected(m, cells);
  const side = actorSide(m);
  const allies = targets.filter((unit) => unit.side === side).map((unit) => unit.name);
  const rivals = targets.filter((unit) => unit.side !== side).map((unit) => unit.name);
  let text: string;
  if (allies.length > 0 && rivals.length > 0) {
    const label = rivals.length === 1 ? "Rival" : "Rivales";
    text = `¡Riesgo aliado! ${allies.join(", ")} · ${label}: ${rivals.join(", ")}`;
  } else if (allies.length > 0) {
    text = `¡Riesgo aliado! ${allies.join(", ")}`;
  } else if (rivals.length > 0) {
    const label = rivals.length === 1 ? "Rival" : "Rivales";
    text = `${label}: ${rivals.join(", ")}`;
  } else {
    text = "Sin afectados";
  }
  return truncateWidth(text, WARNING_MAX_WIDTH);
}
