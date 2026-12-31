import { drawText } from "../../engine/gfx";
import { wasRepeated } from "../../engine/input";
import { type Board, type Cell, type Match, type Unit, same } from "./types";

/** La rejilla táctica ocupa 16×9 casillas de 16 px bajo la franja superior. */
const BOARD_X = 0;
const BOARD_Y = 32;
const TILE = 16;

const AVAILABLE_COLOR = "#5fd7ff";
const ROUTE_COLOR = "#ffb000";
const FOCUS_COLOR = "#f8f8f8";
const STEPS_COLOR = "#f8f8f8";

type ScreenRect = { x: number; y: number; w: number; h: number };

function cellKey(p: Cell): string {
  return `${p.x},${p.y}`;
}

function inside(board: Board, p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/**
 * Desplaza el cursor una casilla según las flechas o WASD (ya mapeados por
 * `input`) y lo mantiene dentro del tablero. No muta `p` y no consume nada.
 */
export function moveCursor(board: Board, p: Cell): Cell {
  const dx = (wasRepeated("right") ? 1 : 0) - (wasRepeated("left") ? 1 : 0);
  const dy = (wasRepeated("down") ? 1 : 0) - (wasRepeated("up") ? 1 : 0);
  const maxX = board.left + board.width - 1;
  const maxY = board.top + board.height - 1;
  const x = board.width > 0 ? clamp(p.x + dx, board.left, maxX) : board.left;
  const y = board.height > 0 ? clamp(p.y + dy, board.top, maxY) : board.top;
  return { x, y };
}

function activeUnit(m: Match): Unit | undefined {
  const key = m.order[0];
  if (key === undefined) return undefined;
  return m.units.find((unit) => unit.key === key);
}

function screenCell(board: Board, cell: Cell): ScreenRect {
  return {
    x: BOARD_X + (cell.x - board.left) * TILE,
    y: BOARD_Y + (cell.y - board.top) * TILE,
    w: TILE,
    h: TILE,
  };
}

function availableCells(paths: Cell[][], origin: Cell | null): Cell[] {
  const cells = new Map<string, Cell>();
  for (const route of paths) {
    for (const cell of route) {
      if (origin && same(cell, origin)) continue;
      cells.set(cellKey(cell), cell);
    }
  }
  return [...cells.values()];
}

/** Ruta hasta `p`: primero la que termina en `p`; si no, el prefijo que lo alcanza. */
function activeRoute(paths: Cell[][], p: Cell): Cell[] {
  let prefix: Cell[] | null = null;
  for (const route of paths) {
    const last = route.at(-1);
    if (last && same(last, p)) return route;
    if (!prefix) {
      const index = route.findIndex((cell) => same(cell, p));
      if (index >= 0) prefix = route.slice(0, index + 1);
    }
  }
  return prefix ?? [];
}

function drawFocus(ctx: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const arm = Math.min(5, size);
  ctx.fillStyle = FOCUS_COLOR;
  // Esquinas en L: forma de foco distinta del sendero de ruta y del punto disponible.
  ctx.fillRect(x, y, arm, 1);
  ctx.fillRect(x, y, 1, arm);
  ctx.fillRect(x + size - arm, y, arm, 1);
  ctx.fillRect(x + size - 1, y, 1, arm);
  ctx.fillRect(x, y + size - 1, arm, 1);
  ctx.fillRect(x, y + size - arm, 1, arm);
  ctx.fillRect(x + size - arm, y + size - 1, arm, 1);
  ctx.fillRect(x + size - 1, y + size - arm, 1, arm);
}

function drawRoute(
  ctx: CanvasRenderingContext2D,
  board: Board,
  route: Cell[],
  origin: Cell | null,
): void {
  const cells = route.filter((cell) => !(origin && same(cell, origin)) && inside(board, cell));
  if (cells.length === 0) return;
  ctx.fillStyle = ROUTE_COLOR;
  const trail: Cell[] = [];
  if (origin && inside(board, origin)) trail.push({ x: origin.x, y: origin.y });
  trail.push(...cells);
  // Recorrido: sendero de 2 px desde la casilla de origen, unido entre pasos.
  for (let i = 0; i < trail.length - 1; i++) {
    const a = trail[i];
    const b = trail[i + 1];
    if (!a || !b) continue;
    const ra = screenCell(board, a);
    const rb = screenCell(board, b);
    if (a.y === b.y && Math.abs(a.x - b.x) === 1) {
      ctx.fillRect(Math.min(ra.x, rb.x) + 7, ra.y + 7, TILE + 2, 2);
    } else if (a.x === b.x && Math.abs(a.y - b.y) === 1) {
      ctx.fillRect(ra.x + 7, Math.min(ra.y, rb.y) + 7, 2, TILE + 2);
    }
  }
  // Anillo 6x6 por casilla: rodea el punto disponible sin taparlo y deja
  // visible un paso suelto aunque la cruz de ataque o la raya de entorno
  // se dibujen encima en scene.ts.
  for (const cell of cells) {
    const r = screenCell(board, cell);
    ctx.fillRect(r.x + 5, r.y + 5, 6, 1);
    ctx.fillRect(r.x + 5, r.y + 10, 6, 1);
    ctx.fillRect(r.x + 5, r.y + 6, 1, 4);
    ctx.fillRect(r.x + 10, r.y + 6, 1, 4);
  }
}

/**
 * Pinta sobre el tablero (origen x=0, y=32, casillas de 16 px en coordenadas
 * de pantalla) las casillas disponibles, el sendero activo hasta el cursor, el
 * foco en `p` y los pasos restantes del actor `order[0]`. El sendero enlaza
 * desde la casilla de origen del actor; el anillo no se dibuja sobre ella.
 */
export function drawPath(ctx: CanvasRenderingContext2D, m: Match, p: Cell, paths: Cell[][]): void {
  const actor = activeUnit(m);
  const origin = actor ? { x: actor.x, y: actor.y } : null;

  drawRoute(ctx, m.board, activeRoute(paths, p), origin);

  for (const cell of availableCells(paths, origin)) {
    const r = screenCell(m.board, cell);
    ctx.fillStyle = AVAILABLE_COLOR;
    ctx.fillRect(r.x + 6, r.y + 6, 4, 4);
  }

  const cursor = screenCell(m.board, p);
  drawFocus(ctx, cursor.x, cursor.y, TILE);

  const steps = actor ? Math.max(0, Math.floor(Number.isFinite(actor.steps) ? actor.steps : 0)) : 0;
  drawText(ctx, `Pasos: ${steps}`, {
    x: BOARD_X + 4,
    y: BOARD_Y + m.board.height * TILE + 4,
    color: STEPS_COLOR,
  });
}
