import { spendAction } from "./budget";
import { record } from "./history";
import { distance, same, type Board, type Cell, type Match, type Order, type Unit } from "./types";
import { spillFlag, wet } from "./water";

/** Prefijo de las casillas congeladas: `ice:x:y = 1`. */
export const ICE_PREFIX = "ice:";

/** Radio en el que una unidad puede congelar un derrame cercano. */
const FREEZE_RANGE = 1;

const STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** Clave de bandera para una casilla de hielo. */
export function iceFlag(p: Cell): string {
  return `${ICE_PREFIX}${p.x}:${p.y}`;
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

function validIceCell(board: Board, p: Cell): boolean {
  if (!inside(board, p)) return false;
  const terrain = board.terrain(p);
  return terrain !== "wall" && terrain !== "table";
}

/** True si `p` es una casilla interior libre cubierta de hielo. */
export function icy(m: Match, p: Cell): boolean {
  if (!validIceCell(m.board, p)) return false;
  const value = m.flags[iceFlag(p)];
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function cellKey(p: Cell): string {
  return `${p.x},${p.y}`;
}

function sortCells(cells: Cell[]): Cell[] {
  return cells.toSorted((a, b) => a.y - b.y || a.x - b.x);
}

function nearestCell(from: Cell, cells: Cell[]): Cell | null {
  let best: Cell | null = null;
  for (const cell of cells) {
    if (
      !best ||
      distance(from, cell) < distance(from, best) ||
      (distance(from, cell) === distance(from, best) &&
        (cell.y < best.y || (cell.y === best.y && cell.x < best.x)))
    ) {
      best = cell;
    }
  }
  return best;
}

/** Componente conexa (ortogonal) de casillas húmedas que contiene `start`. */
function wetComponent(m: Match, start: Cell): Cell[] {
  if (!wet(m, start)) return [];
  const seen = new Set<string>([cellKey(start)]);
  const queue: Cell[] = [{ x: start.x, y: start.y }];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (!current) continue;
    for (const [dx, dy] of STEPS) {
      const next = { x: current.x + dx, y: current.y + dy };
      const id = cellKey(next);
      if (seen.has(id) || !wet(m, next)) continue;
      seen.add(id);
      queue.push(next);
    }
  }
  return sortCells(queue);
}

/** Componentes húmedas distintas con al menos una casilla junto a `u`. */
function nearbyComponents(m: Match, u: Unit): Cell[][] {
  if (!Number.isInteger(u.x) || !Number.isInteger(u.y)) return [];
  const components: Cell[][] = [];
  const covered = new Set<string>();
  const nearby: Cell[] = [];
  for (let dy = -FREEZE_RANGE; dy <= FREEZE_RANGE; dy++) {
    for (let dx = -FREEZE_RANGE; dx <= FREEZE_RANGE; dx++) {
      const cell = { x: u.x + dx, y: u.y + dy };
      if (distance(u, cell) > FREEZE_RANGE || !wet(m, cell)) continue;
      nearby.push(cell);
    }
  }
  for (const cell of sortCells(nearby)) {
    if (covered.has(cellKey(cell))) continue;
    const component = wetComponent(m, cell);
    if (component.length === 0) continue;
    for (const member of component) covered.add(cellKey(member));
    if (component.every((member) => icy(m, member))) continue;
    components.push(component);
  }
  return components;
}

function passable(m: Match, cell: Cell, from: Cell, to: Cell): boolean {
  if (!validIceCell(m.board, cell)) return false;
  if (m.devices.some((device) => same(device, cell))) return false;
  for (const unit of m.units) {
    if (!alive(unit)) continue;
    if (same(unit, from) || same(unit, to)) continue;
    if (same(unit, cell)) return false;
  }
  return true;
}

/**
 * Casilla final de una unidad empujada desde `from` hasta `to`. Si `to` no es
 * hielo, se queda en `to`. Si pisa hielo, sigue en línea recta en la misma
 * dirección mientras pise hielo transitable y termina al salir del hielo o
 * justo antes del primer obstáculo (muro, mesa, borde, objeto u otra unidad
 * viva). No muta el Match, no rebota nunca y no aplica daño; el padre mueve a
 * la unidad y cobra el impacto una sola vez si procede.
 */
export function slide(m: Match, from: Cell, to: Cell): Cell {
  const rest: Cell = { x: to.x, y: to.y };
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return rest;
  if (!icy(m, rest)) return rest;

  let current = rest;
  let remaining = Math.max(1, Math.abs(m.board.width) + Math.abs(m.board.height) + 1);
  while (icy(m, current) && remaining > 0) {
    remaining -= 1;
    const next = { x: current.x + dx, y: current.y + dy };
    if (!passable(m, next, from, to)) break;
    current = next;
  }
  return { x: current.x, y: current.y };
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede congelar un derrame.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!u.action) return "No queda acción disponible.";
  return null;
}

function componentProblem(m: Match, u: Unit, focus: Cell): string | null {
  if (!inside(m.board, focus)) return "La casilla está fuera del tablero.";
  if (distance(u, focus) > FREEZE_RANGE) return "El derrame ya no está al alcance.";
  if (!wet(m, focus)) return "Aquí ya no hay agua que congelar.";
  if (wetComponent(m, focus).every((cell) => icy(m, cell))) {
    return "Esta casilla ya está congelada.";
  }
  return null;
}

function freezeComponent(m: Match, cells: Cell[]): void {
  for (const cell of cells) {
    delete m.flags[spillFlag(cell)];
    m.flags[iceFlag(cell)] = 1;
  }
}

/**
 * Órdenes para congelar los derrames cercanos a `u`: cada componente húmeda
 * conectada con alguna casilla a distancia `FREEZE_RANGE` genera una orden.
 * La vista previa no muta el encuentro; `focus` es la casilla húmeda más
 * cercana y `danger` todas las casillas de la componente que pasarán a hielo.
 * Al aplicar se revalida todo, se gasta la acción principal y solo entonces el
 * agua se convierte en hielo; si falta acción, turno, alcance o ya no hay
 * derrame, `apply` devuelve `false` sin tocar nada.
 */
export function freeze(m: Match, u: Unit): Order[] {
  const orders: Order[] = [];
  for (const component of nearbyComponents(m, u)) {
    const focus = nearestCell(u, component) ?? component[0];
    if (!focus) continue;
    const ready = readiness(m, u);
    const reason = ready ?? componentProblem(m, u, focus);
    const disabled = reason !== null;
    const position = `(${focus.x},${focus.y})`;
    const label = `Congelar derrame en ${position}`;
    const hint = disabled
      ? `${reason} El derrame de ${position} sigue siendo agua.`
      : `Gasta la acción principal y convierte ${component.length} casilla${component.length === 1 ? "" : "s"} de agua en hielo resbaladizo.`;
    orders.push({
      label,
      hint,
      ...(disabled ? { disabled: true } : {}),
      focus: { x: focus.x, y: focus.y },
      danger: component.map((cell) => ({ x: cell.x, y: cell.y })),
      apply: () => {
        if (readiness(m, u) !== null) return false;
        if (componentProblem(m, u, focus) !== null) return false;
        const current = wetComponent(m, focus);
        if (current.length === 0) return false;
        if (!spendAction(u)) return false;
        freezeComponent(m, current);
        record(
          m,
          `El derrame de ${position} se congela: ${current.length} casilla${current.length === 1 ? "" : "s"} de hielo resbaladizo.`,
        );
        return true;
      },
    });
  }
  return orders;
}
