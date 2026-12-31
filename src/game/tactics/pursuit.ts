import { ENEMIES } from "../../data/enemies";
import { spendSteps } from "./budget";
import { visible } from "./sight";
import { type Board, type Cell, type Match, type Unit, distance, same } from "./types";

/** Minimum distance a ranged rival tries to keep from every living party member. */
const SAFE_DISTANCE = 3;

type Score = readonly [number, number, number, number, number, number];

function alive(u: Unit): boolean {
  return Number.isFinite(u.hp) && u.hp > 0;
}

function key(p: Cell): string {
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

function blockedTerrain(board: Board, p: Cell): boolean {
  if (!inside(board, p)) return true;
  const terrain = board.terrain(p);
  return terrain === "wall" || terrain === "table";
}

/** Known danger zones are the area intents fixed to the floor (`target === null`). */
function dangerCells(m: Match): Set<string> {
  const danger = new Set<string>();
  for (const intent of m.intents) {
    if (intent.target !== null) continue;
    for (const cell of intent.cells) danger.add(key(cell));
  }
  return danger;
}

/**
 * Ranged rivals are magic attackers whose magic stat matches or beats both
 * physical stats: Spambot, Flamer, Cuenta Rara and Alucinador. Physical
 * bruisers such as Troll, Clon, Multicuenta, Reporton, Captcha and Hilo
 * Duplicado seek melee access instead.
 */
function isRanged(u: Unit): boolean {
  const def = ENEMIES[u.id];
  if (!def) return false;
  const hasMagic = def.attacks.some((attack) => attack.kind === "magic");
  return hasMagic && def.stats.magia >= def.stats.fuerza && def.stats.magia >= def.stats.aguante;
}

function livingParty(m: Match): Unit[] {
  return m.units.filter((unit) => unit.side === "party" && alive(unit));
}

function primaryTarget(u: Unit, party: Unit[]): Unit | null {
  let best: Unit | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const target of party) {
    const d = distance(u, target);
    if (d < bestDistance) {
      best = target;
      bestDistance = d;
    }
  }
  return best;
}

function minPartyDistance(cell: Cell, party: Unit[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const target of party) {
    const d = distance(cell, target);
    if (d < best) best = d;
  }
  return best;
}

function scoreFor(
  m: Match,
  cell: Cell,
  stepsUsed: number,
  target: Unit,
  party: Unit[],
  ranged: boolean,
  danger: Set<string>,
  devices: Set<string>,
): Score {
  const unsafe = danger.has(key(cell)) || devices.has(key(cell)) ? 1 : 0;
  const blind = visible(m.board, cell, target) ? 0 : 1;
  const distanceCost = ranged
    ? Math.max(0, SAFE_DISTANCE - minPartyDistance(cell, party))
    : distance(cell, target);
  return [unsafe, blind, distanceCost, stepsUsed, cell.y, cell.x];
}

function better(a: Score, b: Score): boolean {
  for (let i = 0; i < a.length; i++) {
    const left = a[i] ?? 0;
    const right = b[i] ?? 0;
    if (left !== right) return left < right;
  }
  return false;
}

type Node = { cell: Cell; cost: number; parent: string | null };

const STEPS: readonly [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

function occupied(m: Match, mover: Unit, p: Cell): boolean {
  return m.units.some(
    (unit) => unit !== mover && unit.key !== mover.key && alive(unit) && same(unit, p),
  );
}

function routeTo(nodes: Map<string, Node>, origin: Cell, target: string): Cell[] | null {
  const route: Cell[] = [];
  const originKey = key(origin);
  let current = nodes.get(target);
  while (current && key(current.cell) !== originKey) {
    route.push({ x: current.cell.x, y: current.cell.y });
    const parent: string | null = current.parent;
    current = parent === null ? undefined : nodes.get(parent);
  }
  return current ? route.toReversed() : null;
}

/**
 * Reachable cells within the remaining step budget, each paired with its
 * shortest route that avoids furniture, devices, living units and danger.
 * Searching with the danger cells already blocked finds safe detours even
 * when the globally shortest route would cross a danger zone.
 */
function safeRoutes(m: Match, u: Unit, danger: Set<string>, devices: Set<string>): Cell[][] {
  const nodes = new Map<string, Node>();
  const originKey = key(u);
  const origin: Cell = { x: u.x, y: u.y };
  const start: Node = { cell: origin, cost: 0, parent: null };
  nodes.set(originKey, start);
  const queue: Node[] = [start];
  const limit = u.steps;
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (!current) continue;
    const nextCost = current.cost + 1;
    if (nextCost > limit) continue;
    for (const [dx, dy] of STEPS) {
      const next: Cell = { x: current.cell.x + dx, y: current.cell.y + dy };
      const id = key(next);
      if (nodes.has(id)) continue;
      if (blockedTerrain(m.board, next)) continue;
      if (danger.has(id) || devices.has(id)) continue;
      if (occupied(m, u, next)) continue;
      const node: Node = { cell: next, cost: nextCost, parent: key(current.cell) };
      nodes.set(id, node);
      queue.push(node);
    }
  }
  return [...nodes.values()]
    .filter((node) => key(node.cell) !== originKey)
    .toSorted((a, b) => a.cost - b.cost || a.cell.y - b.cell.y || a.cell.x - b.cell.x)
    .map((node) => routeTo(nodes, origin, key(node.cell)) ?? []);
}

/**
 * Moves a non-boss living rival after its attack and before its next intent,
 * using its remaining steps along safe routes that avoid furniture, devices,
 * living units and known area danger. Melee rivals seek a valid approach to
 * the nearest living party member; ranged rivals keep their distance while
 * preferring line of sight. Ties and equal scores keep the current cell, so
 * the rival never oscillates between two cells. Deterministic, no randomness;
 * mutates only `u` (position and spent steps) when it moves.
 */
export function pursue(m: Match, u: Unit): void {
  if (u.side !== "enemy" || !m.units.includes(u) || !alive(u)) return;
  if (ENEMIES[u.id]?.boss) return;
  if (!Number.isFinite(u.steps) || u.steps <= 0) return;

  const party = livingParty(m);
  if (party.length === 0) return;
  const target = primaryTarget(u, party);
  if (!target) return;

  const danger = dangerCells(m);
  const devices = new Set(m.devices.map(key));
  const ranged = isRanged(u);
  const origin: Cell = { x: u.x, y: u.y };

  let bestCell: Cell = origin;
  let bestRoute: Cell[] = [];
  let bestScore = scoreFor(m, origin, 0, target, party, ranged, danger, devices);

  for (const route of safeRoutes(m, u, danger, devices)) {
    if (route.length === 0) continue;
    const destination = route.at(-1);
    if (!destination) continue;
    const score = scoreFor(m, destination, route.length, target, party, ranged, danger, devices);
    if (better(score, bestScore)) {
      bestCell = { x: destination.x, y: destination.y };
      bestRoute = route;
      bestScore = score;
    }
  }

  if (bestRoute.length === 0 || same(bestCell, origin)) return;
  if (!spendSteps(u, bestRoute.length)) return;
  u.x = bestCell.x;
  u.y = bestCell.y;
}
