import { techDef } from "../../data/techs";
import type { TechDef } from "../../data/types";
import { spendAction } from "./budget";
import { techRange } from "./catalog";
import { nearby } from "./devices";
import { effect } from "./effect";
import { record } from "./history";
import { inRange } from "./range";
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

/** Las casillas húmedas se guardan como flags numéricos `spill:x:y = ronda límite`. */
const SPILL_PREFIX = "spill:";

/** Rondas que dura un derrame desde que se crea (incluida la ronda de creación). */
export const SPILL_ROUNDS = 2;

/** Longitud máxima en casillas del derrame corto. */
const SPILL_LENGTH = 3;

/** Técnica de rayo que electrifica el derrame. */
export const RAYO_TECH_ID = "rayo-quote";

const STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** Clave de flag de una casilla húmeda. */
export function spillFlag(p: Cell): string {
  return `${SPILL_PREFIX}${p.x}:${p.y}`;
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

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

function alive(u: Unit): boolean {
  return Number.isFinite(u.hp) && u.hp > 0;
}

function cellKey(p: Cell): string {
  return `${p.x},${p.y}`;
}

function parseSpillKey(key: string): Cell | null {
  if (!key.startsWith(SPILL_PREFIX)) return null;
  const parts = key.slice(SPILL_PREFIX.length).split(":");
  if (parts.length !== 2) return null;
  const [xs, ys] = parts;
  if (!xs || !ys || !/^-?\d+$/.test(xs) || !/^-?\d+$/.test(ys)) return null;
  const x = Number(xs);
  const y = Number(ys);
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return null;
  return { x, y };
}

/** Una casilla húmeda debe estar dentro del tablero y no ser muro ni mesa. */
function wetCell(m: Match, p: Cell): boolean {
  if (!inside(m.board, p)) return false;
  const terrain = m.board.terrain(p);
  return terrain !== "wall" && terrain !== "table";
}

/** El agua solo ocupa suelo libre: sin muros, mesas ni objetos. */
function spillable(m: Match, p: Cell): boolean {
  if (!wetCell(m, p)) return false;
  return !m.devices.some((device) => same(device, p));
}

function flagActive(m: Match, flag: string, round: number): boolean {
  const raw = m.flags[flag];
  return typeof raw === "number" && Number.isFinite(raw) && round < raw;
}

/** True si `p` está húmeda en la ronda actual; caduca al llegar a la ronda límite. */
export function wet(m: Match, p: Cell): boolean {
  if (!wetCell(m, p)) return false;
  return flagActive(m, spillFlag(p), currentRound(m));
}

/** Casillas húmedas vigentes, ordenadas de arriba abajo y de izquierda a derecha. */
export function wetCells(m: Match): Cell[] {
  const round = currentRound(m);
  const seen = new Set<string>();
  const cells: Cell[] = [];
  for (const key of Object.keys(m.flags)) {
    if (!key.startsWith(SPILL_PREFIX)) continue;
    const cell = parseSpillKey(key);
    if (!cell || !wetCell(m, cell) || !flagActive(m, key, round)) continue;
    const id = cellKey(cell);
    if (seen.has(id)) continue;
    seen.add(id);
    cells.push(cell);
  }
  return cells.toSorted((a, b) => a.y - b.y || a.x - b.x);
}

/** Retira todos los derrames del encuentro sin tocar otros flags. */
export function clearWet(m: Match): void {
  for (const key of Object.keys(m.flags)) {
    if (key.startsWith(SPILL_PREFIX)) delete m.flags[key];
  }
}

/** Componente de casillas húmedas conectadas ortogonalmente a `start`. */
function componentFrom(m: Match, start: Cell): Cell[] {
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
  return queue.toSorted((a, b) => a.y - b.y || a.x - b.x);
}

/** Componentes húmedas separadas por casillas secas, en orden estable. */
function wetComponents(m: Match): Cell[][] {
  const remaining = new Map(wetCells(m).map((cell) => [cellKey(cell), cell]));
  const components: Cell[][] = [];
  for (const cell of wetCells(m)) {
    const id = cellKey(cell);
    if (!remaining.has(id)) continue;
    const component = componentFrom(m, cell);
    for (const wetPart of component) remaining.delete(cellKey(wetPart));
    if (component.length > 0) components.push(component);
  }
  return components;
}

/** Derrame corto y conectado: crece desde una casilla libre contigua a la bebida. */
function spillCells(m: Match, device: Device, u: Unit): Cell[] {
  const neighbors = STEPS.map(([dx, dy]) => ({ x: device.x + dx, y: device.y + dy })).filter(
    (cell) => spillable(m, cell),
  );
  if (neighbors.length === 0) return [];
  const away = neighbors.filter((cell) => !same(cell, u));
  const pool = away.length > 0 ? away : neighbors;
  const anchor = pool.toSorted(
    (a, b) => distance(u, a) - distance(u, b) || a.y - b.y || a.x - b.x,
  )[0];
  if (!anchor) return [];

  const seen = new Set<string>([cellKey(anchor)]);
  const cells: Cell[] = [anchor];
  const queue: Cell[] = [anchor];
  for (let head = 0; head < queue.length && cells.length < SPILL_LENGTH; head++) {
    const current = queue[head];
    if (!current) continue;
    const nexts = STEPS.map(([dx, dy]) => ({ x: current.x + dx, y: current.y + dy }))
      .filter((cell) => spillable(m, cell) && !seen.has(cellKey(cell)))
      .toSorted((a, b) => a.y - b.y || a.x - b.x);
    for (const next of nexts) {
      if (cells.length >= SPILL_LENGTH) break;
      seen.add(cellKey(next));
      cells.push(next);
      queue.push(next);
    }
  }
  return cells.toSorted((a, b) => a.y - b.y || a.x - b.x);
}

function spillProblem(m: Match, u: Unit, device: Device): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (m.order[0] !== u.key) return "No es el turno de esta unidad.";
  if (!alive(u)) return "La unidad está caída.";
  if (!u.action) return "No queda acción para derramar.";
  if (!m.devices.includes(device) || device.kind !== "drink") {
    return "La bebida ya no está disponible.";
  }
  if (distance(u, device) > 1) return "La bebida ya no está al alcance.";
  if (spillCells(m, device, u).length === 0) {
    return "No hay suelo libre junto a la barra para el derrame.";
  }
  return null;
}

function rayoTech(): TechDef {
  const tech = techDef(RAYO_TECH_ID);
  if (!tech) throw new Error("Falta la técnica Rayo Quote");
  return tech;
}

function canUseRayo(tech: TechDef, u: Unit): boolean {
  return tech.users.includes(u.id) || tech.users.includes(u.key);
}

function electrifyProblem(m: Match, u: Unit, tech: TechDef, component: Cell[]): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (m.order[0] !== u.key) return "No es el turno de esta unidad.";
  if (!alive(u)) return "La unidad está caída.";
  if (!u.action) return "No queda acción para lanzar Rayo.";
  if (!canUseRayo(tech, u)) return "La unidad no conoce Rayo.";
  if (!Number.isFinite(u.level) || u.level < tech.minLevel) return "La unidad aún no conoce Rayo.";
  const cost = tech.mp;
  if (!Number.isFinite(cost) || cost < 0) return "Rayo no tiene un coste válido.";
  if (!Number.isFinite(u.mp) || u.mp < cost)
    return `No hay PM suficientes: Rayo cuesta ${cost} PM.`;
  const reach = techRange(tech);
  if (!component.some((cell) => inRange(m.board, u, cell, reach))) {
    return "El derrame está fuera del alcance de Rayo.";
  }
  return null;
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

/**
 * Órdenes de entorno para `u`:
 * - Junto a una bebida (`distance <= 1`), derramarla crea un derrame corto de
 *   hasta 3 casillas conectadas, gasta la acción y caduca a las `SPILL_ROUNDS`
 *   rondas. La vista previa no muta el Match.
 * - Si existen casillas húmedas, el usuario de Rayo Quote puede electrificar
 *   cada componente húmeda conectada: cuesta los PM de Rayo y la acción, y
 *   daña solo a las unidades vivas situadas sobre esa componente. Las casillas
 *   secas cortan la propagación. `danger` muestra la componente conectada.
 */
export function spills(m: Match, u: Unit): Order[] {
  const orders: Order[] = [];
  for (const device of nearby(m, u)) {
    if (device.kind !== "drink") continue;
    const reason = spillProblem(m, u, device);
    const cells = spillCells(m, device, u);
    const lastRound = currentRound(m) + SPILL_ROUNDS - 1;
    orders.push({
      label: "Derramar bebida",
      hint:
        reason ??
        `Crea un derrame de ${cells.length} casillas húmedas conectadas junto a la barra. Duran hasta la ronda ${lastRound}; gasta la acción.`,
      ...(reason ? { disabled: true } : {}),
      focus: { x: device.x, y: device.y },
      danger: [],
      apply: () => {
        if (spillProblem(m, u, device) !== null) return false;
        const targetCells = spillCells(m, device, u);
        if (targetCells.length === 0) return false;
        if (!spendAction(u)) return false;
        const expiry = currentRound(m) + SPILL_ROUNDS;
        for (const cell of targetCells) m.flags[spillFlag(cell)] = expiry;
        record(
          m,
          `${u.name} derrama una bebida: ${targetCells.length} casillas húmedas hasta la ronda ${expiry - 1}.`,
        );
        return true;
      },
    });
  }

  const tech = rayoTech();
  if (!canUseRayo(tech, u)) return orders;
  const components = wetComponents(m);
  for (const component of components) {
    const anchor = nearestCell(u, component);
    if (!anchor) continue;
    const reachable = component.filter((cell) => inRange(m.board, u, cell, techRange(tech)));
    const focus = nearestCell(u, reachable) ?? anchor;
    const reason = electrifyProblem(m, u, tech, component);
    const cost = tech.mp;
    orders.push({
      label: "Electrificar derrame con Rayo",
      hint:
        reason ??
        `Rayo Quote (${cost} PM): electrocuta a las unidades sobre las ${component.length} casillas húmedas conectadas. Gasta la acción.`,
      ...(reason ? { disabled: true } : {}),
      focus: { x: focus.x, y: focus.y },
      danger: component.map((cell) => ({ x: cell.x, y: cell.y })),
      apply: () => {
        const activeTech = rayoTech();
        if (!wet(m, focus)) return false;
        const current = componentFrom(m, focus);
        if (current.length === 0) return false;
        if (electrifyProblem(m, u, activeTech, current) !== null) return false;
        if (!spendAction(u)) return false;
        u.mp -= activeTech.mp;
        const hits: string[] = [];
        for (const unit of m.units) {
          if (!alive(unit)) continue;
          if (!current.some((cell) => same(cell, unit))) continue;
          const damage = effect(u, unit, activeTech);
          unit.hp = Math.max(0, unit.hp - damage);
          hits.push(unit.name);
        }
        record(
          m,
          hits.length > 0
            ? `Rayo electrifica el derrame (${current.length} casillas): alcanza a ${hits.join(", ")}.`
            : `Rayo electrifica el derrame (${current.length} casillas) sin alcanzar a nadie.`,
        );
        return true;
      },
    });
  }
  return orders;
}
