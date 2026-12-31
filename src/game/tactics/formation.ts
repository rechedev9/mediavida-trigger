import type { Board, Cell, Match, Unit } from "./types";
import { distance } from "./types";

const ALLY_MIN_DISTANCE = 3;
const ALLY_MAX_DISTANCE = 4;

type Placement = { unit: Unit; cell: Cell };

function inside(board: Board, p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.y >= board.top &&
    p.x < board.left + board.width &&
    p.y < board.top + board.height
  );
}

function passable(board: Board, p: Cell): boolean {
  if (!inside(board, p)) return false;
  const terrain = board.terrain(p);
  return terrain === "floor" || terrain === "stage";
}

function key(p: Cell): string {
  return `${p.x},${p.y}`;
}

function boardCells(board: Board): Cell[] {
  const cells: Cell[] = [];
  for (let y = board.top; y < board.top + board.height; y++) {
    for (let x = board.left; x < board.left + board.width; x++) {
      cells.push({ x, y });
    }
  }
  return cells;
}

/**
 * Coloca a todos los combatientes en casillas libres del tablero.
 *
 * El primer rival ocupa `enemy` (el jefe) y el resto se reparte en las casillas
 * libres más cercanas. Los aliados se sitúan a 3-4 casillas del jefe, en la
 * dirección de `hero` (la entrada), sin repetir casilla ni ocupar muros, mesas
 * o dispositivos. Si no hay sitio para todos devuelve `false` sin mover nada.
 */
export function placeUnits(m: Match, hero: Cell, enemy: Cell): boolean {
  const board = m.board;
  const blocked = new Set<string>();
  for (const d of m.devices) blocked.add(key(d));

  if (!passable(board, enemy) || blocked.has(key(enemy))) return false;

  const enemies = m.units.filter((u) => u.side === "enemy");
  const allies = m.units.filter((u) => u.side === "party");
  const occupied = new Set<string>(blocked);
  const enemyPlacements: Placement[] = [];

  const anchor: Cell = { x: enemy.x, y: enemy.y };
  const firstEnemy = enemies[0];
  if (firstEnemy) {
    enemyPlacements.push({ unit: firstEnemy, cell: { ...anchor } });
    occupied.add(key(anchor));
  }

  if (enemies.length > 1) {
    const nearby = boardCells(board)
      .filter((c) => passable(board, c) && !occupied.has(key(c)))
      .toSorted((a, b) => {
        const da = distance(a, anchor);
        const db = distance(b, anchor);
        if (da !== db) return da - db;
        if (a.y !== b.y) return a.y - b.y;
        return a.x - b.x;
      });
    for (const unit of enemies.slice(1)) {
      const cell = nearby.shift();
      if (!cell) return false;
      enemyPlacements.push({ unit, cell });
      occupied.add(key(cell));
    }
  }

  const direction = { x: hero.x - enemy.x, y: hero.y - enemy.y };
  const hasDirection = direction.x !== 0 || direction.y !== 0;
  const directionLength = Math.hypot(direction.x, direction.y);

  type Candidate = { cell: Cell; projection: number; perpendicular: number; dist: number };
  const candidates: Candidate[] = [];
  for (const cell of boardCells(board)) {
    if (!passable(board, cell) || occupied.has(key(cell))) continue;
    const d = distance(cell, enemy);
    if (d < ALLY_MIN_DISTANCE || d > ALLY_MAX_DISTANCE) continue;
    const rel = { x: cell.x - enemy.x, y: cell.y - enemy.y };
    const dot = rel.x * direction.x + rel.y * direction.y;
    if (hasDirection && dot <= 0) continue;
    const projection = hasDirection ? dot / directionLength : 0;
    const perpendicular = hasDirection
      ? Math.abs(rel.x * direction.y - rel.y * direction.x) / directionLength
      : Math.hypot(rel.x, rel.y);
    candidates.push({ cell, projection, perpendicular, dist: d });
  }
  candidates.sort((a, b) => {
    if (a.projection !== b.projection) return b.projection - a.projection;
    if (a.perpendicular !== b.perpendicular) return a.perpendicular - b.perpendicular;
    if (a.dist !== b.dist) return a.dist - b.dist;
    if (a.cell.y !== b.cell.y) return a.cell.y - b.cell.y;
    return a.cell.x - b.cell.x;
  });

  const allyPlacements: Placement[] = [];
  for (const unit of allies) {
    const candidate = candidates.shift();
    if (!candidate) return false;
    allyPlacements.push({ unit, cell: candidate.cell });
    occupied.add(key(candidate.cell));
  }

  for (const placement of [...enemyPlacements, ...allyPlacements]) {
    placement.unit.x = placement.cell.x;
    placement.unit.y = placement.cell.y;
  }
  return true;
}
