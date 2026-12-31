import { type Board, type Cell, type Match, same } from "./types";

const STEPS: readonly [number, number][] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

function inside(board: Board, p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function key(p: Cell): string {
  return `${p.x},${p.y}`;
}

/** Mismas casillas transitables que `path.ts`: suelo y escenario, sin muros, mesas ni objetos. */
function passable(m: Match, p: Cell): boolean {
  if (!inside(m.board, p)) return false;
  const terrain = m.board.terrain(p);
  if (terrain !== "floor" && terrain !== "stage") return false;
  return !m.devices.some((device) => same(device, p));
}

/** Casillas transitables conectadas a `start`; las unidades no actúan como obstáculo aquí. */
function reachable(m: Match, start: Cell): Set<string> {
  const seen = new Set<string>([key(start)]);
  const queue: Cell[] = [{ x: start.x, y: start.y }];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (!current) continue;
    for (const [dx, dy] of STEPS) {
      const next = { x: current.x + dx, y: current.y + dy };
      const id = key(next);
      if (seen.has(id) || !passable(m, next)) continue;
      seen.add(id);
      queue.push(next);
    }
  }
  return seen;
}

/**
 * Comprueba que, tras `placeUnits`, todos los actores vivos estén en casillas
 * transitables distintas y en la misma región conectada del tablero (sin
 * muros, mesas, objetos ni bordes que los separen). Ignora a las unidades como
 * obstáculo para medir conectividad; no muta el encuentro. Un encuentro sin
 * unidades vivas no es un tablero seguro.
 */
export function safeBoard(m: Match): boolean {
  const alive = m.units.filter((unit) => unit.hp > 0);
  if (alive.length === 0) return false;

  const occupied = new Set<string>();
  for (const unit of alive) {
    if (!passable(m, unit)) return false;
    const id = key(unit);
    if (occupied.has(id)) return false;
    occupied.add(id);
  }

  const start = alive[0];
  if (!start) return false;
  const seen = reachable(m, start);
  return alive.every((unit) => seen.has(key(unit)));
}
