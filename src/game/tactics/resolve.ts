import type { TechDef } from "../../data/types";
import type { Board, Cell, Match, Unit } from "./types";
import { distance } from "./types";

type Placement = { unit: Unit; cell: Cell };

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function validAmounts(targets: Unit[], amounts: number[]): boolean {
  if (targets.length === 0 || targets.length !== amounts.length) return false;
  return amounts.every((amount) => Number.isFinite(amount) && amount > 0);
}

function usersFor(m: Match, actor: Unit, tech: TechDef): Unit[] | null {
  if (tech.users.length === 0 || !tech.users.includes(actor.id)) return null;
  const users: Unit[] = [actor];
  const seen = new Set<string>([actor.key]);
  for (const id of tech.users) {
    if (id === actor.id) continue;
    const ally = m.units.find(
      (unit) => unit.id === id && unit.side === actor.side && unit.key !== actor.key,
    );
    if (!ally || !alive(ally) || !ally.reserved || seen.has(ally.key)) return null;
    seen.add(ally.key);
    users.push(ally);
  }
  return users;
}

function validSide(actor: Unit, tech: TechDef | null, target: Unit): boolean {
  const wantsAllies = tech !== null && (tech.target === "ally" || tech.target === "allies");
  return wantsAllies ? target.side === actor.side : target.side !== actor.side;
}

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

function cellKey(p: Cell): string {
  return `${p.x},${p.y}`;
}

function freeCell(m: Match, target: Unit, occupied: Set<string>): Cell | null {
  const origin = { x: target.x, y: target.y };
  if (passable(m.board, origin) && !occupied.has(cellKey(origin))) return origin;
  const candidates: Cell[] = [];
  for (let y = m.board.top; y < m.board.top + m.board.height; y++) {
    for (let x = m.board.left; x < m.board.left + m.board.width; x++) {
      const cell = { x, y };
      if (!passable(m.board, cell) || occupied.has(cellKey(cell))) continue;
      candidates.push(cell);
    }
  }
  candidates.sort((a, b) => distance(a, origin) - distance(b, origin) || a.y - b.y || a.x - b.x);
  return candidates[0] ?? null;
}

function revivePlacements(m: Match, targets: Unit[]): Placement[] | null {
  const occupied = new Set<string>();
  for (const unit of m.units) {
    if (alive(unit)) occupied.add(cellKey(unit));
  }
  for (const device of m.devices) occupied.add(cellKey(device));
  const placements: Placement[] = [];
  for (const target of targets) {
    const cell = freeCell(m, target, occupied);
    if (!cell) return null;
    occupied.add(cellKey(cell));
    placements.push({ unit: target, cell });
  }
  return placements;
}

/**
 * Resuelve una orden ya validada por el padre (alcance y magnitudes positivas).
 * Comprueba sin mutar que el actor sea la cabeza del orden, siga vivo, tenga
 * acción, los blancos sean válidos según su bando y estado KO, y los aliados de
 * combo estén reservados con PM suficiente. Solo entonces descuenta PM y
 * acción, aplica daño, curación, revivido o guardia y retira los KO del orden
 * sin añadir revividos. Un revivido ocupa una casilla libre si la suya está
 * ocupada.
 */
export function resolve(
  m: Match,
  u: Unit,
  t: TechDef | null,
  targets: Unit[],
  amounts: number[],
): boolean {
  if (!m.units.includes(u)) return false;
  if (m.order[0] !== u.key) return false;
  if (!alive(u) || !u.action) return false;
  if (!validAmounts(targets, amounts)) return false;

  const seenTargets = new Set<string>();
  for (const target of targets) {
    if (!m.units.includes(target) || seenTargets.has(target.key)) return false;
    seenTargets.add(target.key);
    if (!Number.isFinite(target.hp)) return false;
    if (!validSide(u, t, target)) return false;
    const needsDown = t !== null && t.kind === "revive";
    if (needsDown ? target.hp > 0 : target.hp <= 0) return false;
  }

  let placements: Placement[] | null = null;
  if (t !== null && t.kind === "revive") {
    placements = revivePlacements(m, targets);
    if (!placements) return false;
  }

  let users: Unit[] = [u];
  let cost = 0;
  if (t) {
    const found = usersFor(m, u, t);
    if (!found) return false;
    users = found;
    cost = t.mp;
    if (!Number.isFinite(cost) || cost < 0) return false;
    for (const user of users) {
      if (!Number.isFinite(user.mp) || user.mp < cost) return false;
    }
  }

  u.action = false;
  for (const user of users) {
    user.mp -= cost;
    user.action = false;
    user.reserved = false;
  }

  const revived = new Set<string>();
  if (t === null || t.kind === "physical" || t.kind === "magic") {
    for (const [index, target] of targets.entries()) {
      target.hp = Math.max(0, target.hp - (amounts[index] ?? 0));
    }
  } else if (t.kind === "heal") {
    for (const [index, target] of targets.entries()) {
      target.hp = Math.min(target.maxHp, target.hp + (amounts[index] ?? 0));
    }
  } else if (t.kind === "revive") {
    for (const [index, target] of targets.entries()) {
      target.hp = Math.min(target.maxHp, amounts[index] ?? 0);
      revived.add(target.key);
    }
    for (const placement of placements ?? []) {
      placement.unit.x = placement.cell.x;
      placement.unit.y = placement.cell.y;
    }
  } else if (t.kind === "buff") {
    for (const [index, target] of targets.entries()) {
      m.flags[`guard:${target.key}`] = amounts[index] ?? 0;
    }
  }

  const living = new Set(m.units.filter(alive).map((unit) => unit.key));
  m.order = m.order.filter((key) => living.has(key) && !revived.has(key));
  return true;
}
