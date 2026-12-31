import { enemyDef } from "../../data/enemies";
import type { EnemyAttack, EnemyDef } from "../../data/types";
import { distance, same, type Board, type Cell, type Intent, type Match, type Unit } from "./types";

const AREA_RADIUS = 1;
const MAX_DAMAGE = 9999;
const MAX_WEIGHT_SLOTS = 99;

function inside(board: Board, p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

/** 3x3 alineado a casillas, recortado al tablero y sin muros. */
function areaAt(board: Board, center: Cell): Cell[] {
  const cells: Cell[] = [];
  for (let dy = -AREA_RADIUS; dy <= AREA_RADIUS; dy++) {
    for (let dx = -AREA_RADIUS; dx <= AREA_RADIUS; dx++) {
      const p = { x: center.x + dx, y: center.y + dy };
      if (!inside(board, p)) continue;
      if (board.terrain(p) === "wall") continue;
      cells.push(p);
    }
  }
  return cells.toSorted((a, b) => a.y - b.y || a.x - b.x);
}

function livingParty(m: Match): Unit[] {
  return m.units.filter((unit) => unit.side === "party" && unit.hp > 0);
}

function stableHash(text: string): number {
  let hash = 0;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  }
  return hash;
}

/**
 * Elige un ataque de la definición con una ruleta determinista por actor y ronda:
 * el peso marca cuántas casillas ocupa cada ataque en el ciclo, sin usar azar.
 */
function attackFor(def: EnemyDef, u: Unit, round: number): EnemyAttack | null {
  const cycle: EnemyAttack[] = [];
  for (const attack of def.attacks) {
    const weight =
      Number.isFinite(attack.weight) && attack.weight > 0
        ? Math.min(MAX_WEIGHT_SLOTS, Math.max(1, Math.round(attack.weight)))
        : 1;
    for (let i = 0; i < weight; i++) cycle.push(attack);
  }
  if (cycle.length === 0) return null;
  const turn = Number.isFinite(round) ? Math.max(1, Math.floor(round)) : 1;
  const index = (stableHash(u.key) + turn - 1) % cycle.length;
  return cycle[index] ?? null;
}

/** Daño base esperado con las mismas estadísticas y mitigación que `strike`, sin azar. */
function estimateDamage(u: Unit, attack: EnemyAttack, target: Unit): number {
  const raw =
    attack.kind === "physical"
      ? u.stats.fuerza * 2 + u.level * 1.5
      : u.stats.magia * 2.2 + u.level * 1.5;
  const defense = attack.kind === "physical" ? target.stats.aguante : target.stats.defMagica;
  const mitigation = 60 / (60 + Math.max(0, defense) * 1.5);
  const base = raw * Math.max(0, attack.power) * mitigation;
  if (!Number.isFinite(base) || base <= 0) return 0;
  return Math.min(MAX_DAMAGE, Math.max(1, Math.round(base)));
}

function nearestTarget(u: Unit, party: Unit[]): Unit | null {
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

type AreaPlan = { cells: Cell[]; victims: Unit[] };

/** Busca la casilla de un aliado cuyo 3x3 cubra a más aliados vivos; desempata por cercanía al actor. */
function planArea(m: Match, u: Unit, party: Unit[]): AreaPlan | null {
  let best: AreaPlan | null = null;
  let bestScore = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  const seen = new Set<string>();
  for (const candidate of party) {
    const token = `${candidate.x},${candidate.y}`;
    if (seen.has(token)) continue;
    seen.add(token);
    const cells = areaAt(m.board, candidate);
    if (cells.length === 0) continue;
    const victims = party.filter((unit) => cells.some((cell) => same(cell, unit)));
    const d = distance(u, candidate);
    if (victims.length > bestScore || (victims.length === bestScore && d < bestDistance)) {
      best = { cells, victims };
      bestScore = victims.length;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * Declara de forma pura y determinista la próxima acción de un enemigo genérico.
 *
 * - Ataque `one`: `target` es la clave del aliado vivo más cercano y `cells` su casilla;
 *   el golpe sigue a la unidad.
 * - Ataque `all`: `target` es `null` y `cells` es un 3x3 fijado al suelo sobre el grupo
 *   aliado que más cubre; el daño es la media esperada contra los aliados del área.
 * - `damage` usa estadísticas, nivel, poder y defensa sin azar.
 * No modifica `m`; el llamador guarda la intención y los jefes pueden sobrescribirla.
 * Sin aliados vivos devuelve una intención vacía con daño 0.
 */
export function declareIntent(m: Match, u: Unit): Intent {
  const def = enemyDef(u.id);
  const attack = attackFor(def, u, m.round);
  if (!attack) {
    return { actor: u.key, name: "Ataque", target: null, cells: [], damage: 0 };
  }
  const party = livingParty(m);
  if (party.length === 0) {
    return { actor: u.key, name: attack.name, target: null, cells: [], damage: 0 };
  }

  if (attack.target === "all") {
    const plan = planArea(m, u, party);
    if (!plan) {
      return { actor: u.key, name: attack.name, target: null, cells: [], damage: 0 };
    }
    const total = plan.victims.reduce((sum, victim) => sum + estimateDamage(u, attack, victim), 0);
    const damage = plan.victims.length > 0 ? Math.round(total / plan.victims.length) : 0;
    return { actor: u.key, name: attack.name, target: null, cells: plan.cells, damage };
  }

  const target = nearestTarget(u, party);
  if (!target) {
    return { actor: u.key, name: attack.name, target: null, cells: [], damage: 0 };
  }
  return {
    actor: u.key,
    name: attack.name,
    target: target.key,
    cells: [{ x: target.x, y: target.y }],
    damage: estimateDamage(u, attack, target),
  };
}
