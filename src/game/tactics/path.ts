import { type Cell, type Match, type Unit, same } from "./types";

const BLOCKING_TERRAIN: ReadonlySet<string> = new Set(["wall", "table"]);
const STEPS: readonly [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

type Node = { cell: Cell; cost: number; parent: string | null };

function key(p: Cell): string {
  return `${p.x},${p.y}`;
}

function inside(m: Match, p: Cell): boolean {
  const b = m.board;
  return p.x >= b.left && p.x < b.left + b.width && p.y >= b.top && p.y < b.top + b.height;
}

/** Out of the board acts as a wall; tables and placed devices block movement too. */
function obstacle(m: Match, p: Cell): boolean {
  if (!inside(m, p)) return true;
  if (BLOCKING_TERRAIN.has(m.board.terrain(p))) return true;
  return m.devices.some((device) => same(device, p));
}

/** Any living unit other than the mover occupies its cell and blocks the route. */
function occupied(m: Match, mover: Unit, p: Cell): boolean {
  return m.units.some(
    (unit) => unit !== mover && unit.key !== mover.key && unit.hp > 0 && same(unit, p),
  );
}

function budget(u: Unit): number {
  if (!Number.isFinite(u.steps) || u.steps < 0) return 0;
  return u.steps;
}

/** Reachable cells with shortest orthogonal paths, origin excluded from each route. */
function explore(m: Match, u: Unit): Map<string, Node> {
  const nodes = new Map<string, Node>();
  const origin = key(u);
  const limit = budget(u);
  const start: Node = { cell: { x: u.x, y: u.y }, cost: 0, parent: null };
  nodes.set(origin, start);
  const queue: Node[] = [start];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (!current) continue;
    const nextCost = current.cost + 1;
    if (nextCost > limit) continue;
    for (const [dx, dy] of STEPS) {
      const next: Cell = { x: current.cell.x + dx, y: current.cell.y + dy };
      const id = key(next);
      if (nodes.has(id)) continue;
      if (obstacle(m, next) || occupied(m, u, next)) continue;
      const node: Node = { cell: next, cost: nextCost, parent: key(current.cell) };
      nodes.set(id, node);
      queue.push(node);
    }
  }
  return nodes;
}

function routeTo(nodes: Map<string, Node>, origin: Unit, target: Cell): Cell[] | null {
  const targetKey = key(target);
  if (!nodes.has(targetKey)) return null;
  const route: Cell[] = [];
  let current = nodes.get(targetKey);
  const originKey = key(origin);
  while (current && key(current.cell) !== originKey) {
    route.push({ x: current.cell.x, y: current.cell.y });
    const parent: string | null = current.parent;
    current = parent === null ? undefined : nodes.get(parent);
  }
  if (!current) return null;
  return route.toReversed();
}

/**
 * All cells reachable by `u` within its remaining step budget, each paired with
 * its shortest orthogonal route. Routes exclude the origin cell. Tables, walls,
 * devices, out-of-board cells and living units block movement. Does not mutate.
 */
export function paths(m: Match, u: Unit): Cell[][] {
  const nodes = explore(m, u);
  const originKey = key(u);
  return [...nodes.values()]
    .filter((node) => key(node.cell) !== originKey)
    .toSorted((a, b) => a.cost - b.cost || a.cell.y - b.cell.y || a.cell.x - b.cell.x)
    .map((node) => {
      const route = routeTo(nodes, u, node.cell);
      return route ?? [];
    });
}

/**
 * Shortest orthogonal route from `u` to `p`, excluding the origin, or `null`
 * when `p` is blocked, unreachable or outside the remaining step budget.
 * Returns an empty route when `p` is the origin. Does not mutate.
 */
export function pathTo(m: Match, u: Unit, p: Cell): Cell[] | null {
  if (!inside(m, p)) return null;
  if (same(p, u)) return [];
  const nodes = explore(m, u);
  return routeTo(nodes, u, p);
}
