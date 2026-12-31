import type { Board, Cell } from "./types";
import { same } from "./types";

type Fraction = { n: number; d: number };

function inside(board: Board, p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function blocks(board: Board, p: Cell): boolean {
  if (!inside(board, p)) return true;
  return board.terrain(p) === "wall";
}

/**
 * Casillas intermedias entre `a` y `b`, en orden y sin incluir los extremos.
 * Solo devuelve las casillas cuyo interior cruza el segmento entre centros;
 * si la línea pasa por una esquina exacta, las casillas laterales no se
 * listan aquí (la regla de esquinas se aplica en `visible`).
 */
export function ray(a: Cell, b: Cell): Cell[] {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const events: Fraction[] = [
    { n: 0, d: 1 },
    { n: 1, d: 1 },
  ];
  const addEvents = (delta: number) => {
    const steps = Math.abs(delta);
    const den = steps * 2;
    for (let offset = 1; offset < den; offset += 2) events.push({ n: offset, d: den });
  };
  addEvents(dx);
  addEvents(dy);
  events.sort((p, q) => p.n * q.d - q.n * p.d);
  const unique: Fraction[] = [];
  for (const event of events) {
    const last = unique[unique.length - 1];
    if (!last || event.n * last.d !== last.n * event.d) unique.push(event);
  }
  const cells: Cell[] = [];
  for (let i = 0; i < unique.length - 1; i++) {
    const p = unique[i];
    const q = unique[i + 1];
    if (!p || !q) continue;
    // Punto medio del intervalo: nunca cae sobre un borde de casilla.
    const mn = p.n * q.d + q.n * p.d;
    const md = 2 * p.d * q.d;
    const xn = (2 * a.x + 1) * md + 2 * dx * mn;
    const yn = (2 * a.y + 1) * md + 2 * dy * mn;
    const cell: Cell = { x: Math.floor(xn / (2 * md)), y: Math.floor(yn / (2 * md)) };
    if (same(cell, a) || same(cell, b)) continue;
    const last = cells[cells.length - 1];
    if (last && same(last, cell)) continue;
    cells.push(cell);
  }
  return cells;
}

/**
 * Intersección exacta del segmento entre los centros de `a` y `b` con el
 * cuadrado cerrado de `cell`. Al ser cerrado, tocar una esquina cuenta.
 */
function touches(a: Cell, b: Cell, cell: Cell): boolean {
  let loN = 0;
  let loD = 1;
  let hiN = 2;
  let hiD = 1;
  const clip = (start: number, delta: number, low: number, high: number): boolean => {
    if (delta === 0) return start >= low && start <= high;
    const den = Math.abs(delta);
    const sign = delta > 0 ? 1 : -1;
    let nA = (low - start) * sign;
    let nB = (high - start) * sign;
    if (nA > nB) {
      const swap = nA;
      nA = nB;
      nB = swap;
    }
    if (nA * loD > loN * den) {
      loN = nA;
      loD = den;
    }
    if (nB * hiD < hiN * den) {
      hiN = nB;
      hiD = den;
    }
    return loN * hiD <= hiN * loD;
  };
  if (!clip(2 * a.x + 1, b.x - a.x, 2 * cell.x, 2 * cell.x + 2)) return false;
  return clip(2 * a.y + 1, b.y - a.y, 2 * cell.y, 2 * cell.y + 2);
}

/**
 * Línea de visión entre dos casillas. Solo las paredes bloquean; las mesas y
 * el escenario son mobiliario bajo y dejan ver. Fuera del tablero es pared.
 * Ante una esquina exacta, cualquiera de las casillas laterales que toca el
 * segmento bloquea, en ambos sentidos.
 */
export function visible(board: Board, a: Cell, b: Cell): boolean {
  if (!inside(board, a) || !inside(board, b)) return false;
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const cell: Cell = { x, y };
      if (touches(a, b, cell) && blocks(board, cell)) return false;
    }
  }
  return true;
}
