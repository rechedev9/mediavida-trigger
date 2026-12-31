import { nearby } from "./devices";
import {
  distance,
  same,
  type Board,
  type Cell,
  type Device,
  type Match,
  type Order,
  type Unit,
} from "./types";

/** Las casillas con humo se guardan como flags numéricos `smoke:x:y = 1`. */
const SMOKE_PREFIX = "smoke:";

function cellKey(p: Cell): string {
  return `${p.x},${p.y}`;
}

/** Clave de flag para una casilla de humo. */
export function smokeFlag(p: Cell): string {
  return `${SMOKE_PREFIX}${p.x}:${p.y}`;
}

/** Clave de flag con la última ronda en la que se usó un ventilador. */
export function fanUsedFlag(fan: Device): string {
  return `fan-round:${fan.id}`;
}

function inside(board: Board, p: Cell): boolean {
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return false;
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

/** El humo solo ocupa casillas interiores que no sean pared. */
function validSmokeCell(board: Board, p: Cell): boolean {
  return inside(board, p) && board.terrain(p) !== "wall";
}

function positive(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function parseKey(key: string): Cell | null {
  if (!key.startsWith(SMOKE_PREFIX)) return null;
  const rest = key.slice(SMOKE_PREFIX.length);
  const parts = rest.split(":");
  if (parts.length !== 2) return null;
  const [xs, ys] = parts;
  if (!xs || !ys || !/^-?\d+$/.test(xs) || !/^-?\d+$/.test(ys)) return null;
  const x = Number(xs);
  const y = Number(ys);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return null;
  return { x, y };
}

/** Casillas con humo ahora mismo, ordenadas de arriba abajo y de izquierda a derecha. */
export function smokeCells(m: Match): Cell[] {
  const seen = new Set<string>();
  const cells: Cell[] = [];
  for (const key of Object.keys(m.flags)) {
    if (!positive(m.flags[key])) continue;
    const cell = parseKey(key);
    if (!cell || !validSmokeCell(m.board, cell)) continue;
    const id = cellKey(cell);
    if (seen.has(id)) continue;
    seen.add(id);
    cells.push(cell);
  }
  return cells.toSorted((a, b) => a.y - b.y || a.x - b.x);
}

function writeCells(m: Match, cells: Cell[]): void {
  for (const key of Object.keys(m.flags)) {
    if (key.startsWith(SMOKE_PREFIX)) delete m.flags[key];
  }
  const seen = new Set<string>();
  for (const cell of cells) {
    if (!validSmokeCell(m.board, cell)) continue;
    const id = cellKey(cell);
    if (seen.has(id)) continue;
    seen.add(id);
    m.flags[smokeFlag(cell)] = 1;
  }
}

/** Coloca exactamente las casillas indicadas como nube de humo; ignora muros y exterior. */
export function seedSmoke(m: Match, cells: Cell[]): Cell[] {
  writeCells(m, cells);
  return smokeCells(m);
}

/** Coloca una nube cuadrada de radio `radius` alrededor de `center`, recortada al tablero y muros. */
export function placeSmoke(m: Match, center: Cell, radius = 1): Cell[] {
  const r = Number.isFinite(radius) ? Math.max(0, Math.floor(radius)) : 0;
  const cells: Cell[] = [];
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      cells.push({ x: center.x + dx, y: center.y + dy });
    }
  }
  return seedSmoke(m, cells);
}

/** Retira todo el humo del encuentro sin tocar otros flags. */
export function clearSmoke(m: Match): void {
  writeCells(m, []);
}

/** True si `p` es una casilla interior no pared cubierta por humo. */
export function smoky(m: Match, p: Cell): boolean {
  if (!validSmokeCell(m.board, p)) return false;
  return positive(m.flags[smokeFlag(p)]);
}

/** Intersección exacta del segmento entre centros con el cuadrado cerrado de `cell`. */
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
 * True si el humo impide la línea de visión entre `a` y `b`: ambos extremos
 * están en humo o el segmento entre sus centros toca una casilla con humo.
 * Solo evalúa el humo; las paredes se consultan con `visible` en el padre.
 */
export function obscured(m: Match, a: Cell, b: Cell): boolean {
  if (same(a, b)) return false;
  if (!inside(m.board, a) || !inside(m.board, b)) return false;
  if (smoky(m, a) || smoky(m, b)) return true;
  const minX = Math.min(a.x, b.x);
  const maxX = Math.max(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxY = Math.max(a.y, b.y);
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const cell = { x, y };
      if (smoky(m, cell) && touches(a, b, cell)) return true;
    }
  }
  return false;
}

/** Dirección de soplado de un ventilador: hacia el centro del tablero por su eje dominante. */
export function fanDirection(m: Match, fan: Cell): Cell {
  const b = m.board;
  const dx = 2 * b.left + b.width - 1 - 2 * fan.x;
  const dy = 2 * b.top + b.height - 1 - 2 * fan.y;
  if (dx === 0 && dy === 0) return { x: 1, y: 0 };
  if (Math.abs(dx) >= Math.abs(dy)) return { x: dx >= 0 ? 1 : -1, y: 0 };
  return { x: 0, y: dy >= 0 ? 1 : -1 };
}

function directionHint(dir: Cell): string {
  if (dir.x > 0) return "a la derecha";
  if (dir.x < 0) return "a la izquierda";
  if (dir.y > 0) return "hacia abajo";
  return "hacia arriba";
}

function sortCells(cells: Cell[]): Cell[] {
  return cells.toSorted((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * Desplaza la nube una casilla en `dir`. Cada columna de humo avanza mientras
 * la casilla destino sea interior y no sea pared; si choca, se queda entera y
 * bloquea a las casillas que empuja detrás. No muta el Match.
 */
function shiftCells(m: Match, dir: Cell): Cell[] {
  const cells = smokeCells(m);
  const blocked = new Set<string>();
  const result = new Map<string, Cell>();
  const ordered = cells.toSorted((p, q) => {
    const ahead = (q.x - p.x) * dir.x + (q.y - p.y) * dir.y;
    if (ahead !== 0) return ahead;
    return p.y - q.y || p.x - q.x;
  });
  for (const cell of ordered) {
    const dest = { x: cell.x + dir.x, y: cell.y + dir.y };
    if (validSmokeCell(m.board, dest) && !blocked.has(cellKey(dest))) {
      result.set(cellKey(dest), dest);
    } else {
      blocked.add(cellKey(cell));
      result.set(cellKey(cell), cell);
    }
  }
  return sortCells([...result.values()]);
}

function sameCloud(a: Cell[], b: Cell[]): boolean {
  if (a.length !== b.length) return false;
  const keys = new Set(a.map(cellKey));
  return b.every((cell) => keys.has(cellKey(cell)));
}

function usable(m: Match, u: Unit, fan: Device): boolean {
  if (m.order[0] !== u.key) return false;
  if (!(u.hp > 0) || !u.action) return false;
  if (fan.kind !== "fan" || !fan.on) return false;
  if (!m.devices.includes(fan)) return false;
  if (distance(u, fan) > 1) return false;
  return m.flags[fanUsedFlag(fan)] !== m.round;
}

/**
 * Órdenes para los ventiladores al alcance de `u` (distancia 1, incluida su
 * casilla), una vez por ronda y gastando la acción principal al confirmar.
 * `danger` es la vista previa: coincide con las casillas que tendrá el humo
 * tras `apply`. No muta el Match hasta confirmar.
 */
export function fans(m: Match, u: Unit): Order[] {
  return nearby(m, u)
    .filter((device) => device.kind === "fan")
    .map((fan) => {
      const dir = fanDirection(m, fan);
      const preview = shiftCells(m, dir);
      const current = smokeCells(m);
      let reason: string | null = null;
      if (m.order[0] !== u.key) reason = "No es el turno de esta unidad.";
      else if (!(u.hp > 0)) reason = "La unidad está caída.";
      else if (!fan.on) reason = "El ventilador está apagado.";
      else if (m.flags[fanUsedFlag(fan)] === m.round) reason = "Ya se usó en esta ronda.";
      else if (!u.action) reason = "No queda acción para usar el ventilador.";
      else if (current.length === 0) reason = "No hay humo que mover.";
      else if (sameCloud(current, preview)) reason = "El humo está bloqueado por una pared.";
      return {
        label: "Ventilador",
        hint: reason ?? `Mueve el humo una casilla ${directionHint(dir)}. Una vez por ronda.`,
        disabled: reason !== null,
        focus: { x: fan.x, y: fan.y },
        danger: preview.map((cell) => ({ x: cell.x, y: cell.y })),
        apply: () => {
          if (!usable(m, u, fan)) return false;
          const nextDir = fanDirection(m, fan);
          const before = smokeCells(m);
          const after = shiftCells(m, nextDir);
          if (sameCloud(before, after)) return false;
          writeCells(m, after);
          m.flags[fanUsedFlag(fan)] = m.round;
          u.action = false;
          return true;
        },
      };
    });
}
