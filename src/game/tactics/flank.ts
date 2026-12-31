import { type Board, type Cell, type Match, type Unit, same } from "./types";

const OBSTACLES: ReadonlySet<string> = new Set(["wall", "table"]);

function inside(board: Board, p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function blocked(m: Match, p: Cell): boolean {
  if (!inside(m.board, p)) return true;
  return OBSTACLES.has(m.board.terrain(p));
}

/** True when actor and a living ally flank target from opposite adjacent cells. */
export function flanked(m: Match, actor: Unit, target: Unit): boolean {
  if (actor === target || actor.key === target.key) return false;
  if (actor.side === target.side) return false;
  if (actor.hp <= 0 || target.hp <= 0) return false;
  if (blocked(m, actor) || blocked(m, target)) return false;
  const dx = actor.x - target.x;
  const dy = actor.y - target.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return false;
  const opposite: Cell = { x: target.x - dx, y: target.y - dy };
  if (blocked(m, opposite)) return false;
  for (const ally of m.units) {
    if (ally === actor || ally === target) continue;
    if (ally.key === actor.key || ally.key === target.key) continue;
    if (ally.side !== actor.side || ally.hp <= 0) continue;
    if (same(ally, opposite)) return true;
  }
  return false;
}
