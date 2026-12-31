import { enemyDef } from "../../data/enemies";
import type { EnemyAttack } from "../../data/types";
import { distance, same, type Board, type Cell, type Intent, type Match, type Unit } from "./types";

const TROLL_SIGNAL = "Aislar";
const SPAMBOT_SIGNAL = "Controlar pasillo";
const ISOLATION_RADIUS = 2;
const CORRIDOR_LENGTH = 5;
const MAX_DAMAGE = 9999;

function livingParty(m: Match): Unit[] {
  return m.units.filter((unit) => unit.side === "party" && unit.hp > 0);
}

function inside(board: Board, p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function blocked(board: Board, p: Cell): boolean {
  if (!inside(board, p)) return true;
  const terrain = board.terrain(p);
  return terrain === "wall" || terrain === "table";
}

function baseAttackName(name: string): string {
  for (const signal of [SPAMBOT_SIGNAL, TROLL_SIGNAL]) {
    if (name === signal) return "";
    const prefix = `${signal}: `;
    if (name.startsWith(prefix)) return name.slice(prefix.length);
  }
  return name;
}

function signalName(signal: string, attack: string): string {
  return attack.length > 0 ? `${signal}: ${attack}` : signal;
}

function findAttack(u: Unit, attackName: string): EnemyAttack | null {
  return enemyDef(u.id).attacks.find((attack) => attack.name === attackName) ?? null;
}

/** Daño base esperado con la misma fórmula determinista que `declareIntent`. */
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

function averageDamage(u: Unit, attack: EnemyAttack, victims: Unit[]): number {
  if (victims.length === 0) return 0;
  const total = victims.reduce((sum, victim) => sum + estimateDamage(u, attack, victim), 0);
  return Math.round(total / victims.length);
}

/**
 * Elige al aliado vivo más aislado de su grupo: primero el que tiene menos
 * compañeros a distancia 2 o menos, luego el que tiene más lejos al más
 * cercano, después el más próximo al Troll y, por último, el orden de `m.units`.
 */
function isolatedAlly(u: Unit, party: Unit[]): Unit | null {
  let best: Unit | null = null;
  let bestNearby = Number.POSITIVE_INFINITY;
  let bestNearest = Number.NEGATIVE_INFINITY;
  let bestActorDistance = Number.POSITIVE_INFINITY;
  for (const candidate of party) {
    let nearby = 0;
    let nearest = Number.POSITIVE_INFINITY;
    for (const other of party) {
      if (other === candidate) continue;
      const d = distance(candidate, other);
      if (d <= ISOLATION_RADIUS) nearby++;
      if (d < nearest) nearest = d;
    }
    const actorDistance = distance(u, candidate);
    const better =
      nearby < bestNearby ||
      (nearby === bestNearby && nearest > bestNearest) ||
      (nearby === bestNearby && nearest === bestNearest && actorDistance < bestActorDistance);
    if (better) {
      best = candidate;
      bestNearby = nearby;
      bestNearest = nearest;
      bestActorDistance = actorDistance;
    }
  }
  return best;
}

function adaptTroll(m: Match, u: Unit, intent: Intent): Intent {
  const party = livingParty(m);
  if (party.length === 0) return intent;
  const target = isolatedAlly(u, party);
  if (!target) return intent;
  const attackName = baseAttackName(intent.name);
  const attack = findAttack(u, attackName);
  return {
    actor: intent.actor,
    name: signalName(TROLL_SIGNAL, attackName),
    target: target.key,
    cells: [{ x: target.x, y: target.y }],
    damage: attack ? estimateDamage(u, attack, target) : intent.damage,
  };
}

type LineCandidate = { cells: Cell[]; vertical: boolean };

function windows(line: Cell[], vertical: boolean): LineCandidate[] {
  if (line.length === 0) return [];
  const size = Math.min(CORRIDOR_LENGTH, line.length);
  const out: LineCandidate[] = [];
  for (let start = 0; start + size <= line.length; start++) {
    out.push({
      cells: line.slice(start, start + size).map((cell) => ({ x: cell.x, y: cell.y })),
      vertical,
    });
  }
  return out;
}

function rowCandidates(board: Board): LineCandidate[] {
  const out: LineCandidate[] = [];
  for (let y = board.top; y < board.top + board.height; y++) {
    let run: Cell[] = [];
    for (let x = board.left; x <= board.left + board.width; x++) {
      const cell = { x, y };
      if (x < board.left + board.width && !blocked(board, cell)) {
        run.push(cell);
      } else {
        if (run.length > 0) out.push(...windows(run, false));
        run = [];
      }
    }
  }
  return out;
}

function columnCandidates(board: Board): LineCandidate[] {
  const out: LineCandidate[] = [];
  for (let x = board.left; x < board.left + board.width; x++) {
    let run: Cell[] = [];
    for (let y = board.top; y <= board.top + board.height; y++) {
      const cell = { x, y };
      if (y < board.top + board.height && !blocked(board, cell)) {
        run.push(cell);
      } else {
        if (run.length > 0) out.push(...windows(run, true));
        run = [];
      }
    }
  }
  return out;
}

function flankingBlocks(board: Board, candidate: LineCandidate): number {
  let count = 0;
  for (const cell of candidate.cells) {
    const sides = candidate.vertical
      ? [
          { x: cell.x - 1, y: cell.y },
          { x: cell.x + 1, y: cell.y },
        ]
      : [
          { x: cell.x, y: cell.y - 1 },
          { x: cell.x, y: cell.y + 1 },
        ];
    for (const side of sides) {
      if (blocked(board, side)) count++;
    }
  }
  return count;
}

function nearestCellDistance(u: Unit, cells: Cell[]): number {
  let best = Number.POSITIVE_INFINITY;
  for (const cell of cells) {
    const d = distance(u, cell);
    if (d < best) best = d;
  }
  return best;
}

type CorridorPlan = { cells: Cell[]; victims: Unit[] };

/**
 * Busca un tramo recto de pasillo (horizontal o vertical) que cubra al mayor
 * número de aliados vivos; desempata por paredes o mesas que lo flanquean, por
 * cercanía al Spambot y por el orden estable de filas y columnas.
 */
function corridorPlan(m: Match, u: Unit, party: Unit[]): CorridorPlan | null {
  let best: CorridorPlan | null = null;
  let bestVictims = 0;
  let bestFlanking = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  const candidates = [...rowCandidates(m.board), ...columnCandidates(m.board)];
  for (const candidate of candidates) {
    const victims = party.filter((unit) => candidate.cells.some((cell) => same(cell, unit)));
    if (victims.length === 0) continue;
    const flanking = flankingBlocks(m.board, candidate);
    const actorDistance = nearestCellDistance(u, candidate.cells);
    const better =
      victims.length > bestVictims ||
      (victims.length === bestVictims && flanking > bestFlanking) ||
      (victims.length === bestVictims && flanking === bestFlanking && actorDistance < bestDistance);
    if (better) {
      best = { cells: candidate.cells, victims };
      bestVictims = victims.length;
      bestFlanking = flanking;
      bestDistance = actorDistance;
    }
  }
  if (!best) return null;
  return {
    cells: best.cells.toSorted((a, b) => a.y - b.y || a.x - b.x),
    victims: best.victims,
  };
}

function adaptSpambot(m: Match, u: Unit, intent: Intent): Intent {
  const party = livingParty(m);
  if (party.length === 0) return intent;
  const plan = corridorPlan(m, u, party);
  if (!plan) return intent;
  const attackName = baseAttackName(intent.name);
  const attack = findAttack(u, attackName);
  return {
    actor: intent.actor,
    name: signalName(SPAMBOT_SIGNAL, attackName),
    target: null,
    cells: plan.cells,
    damage: attack ? averageDamage(u, attack, plan.victims) : intent.damage,
  };
}

/**
 * Ajusta de forma pura y determinista la intención declarada según la conducta
 * del enemigo, sin mover unidades ni mutar `m`, `u` ni `intent`:
 * - Troll: dirige el golpe al aliado vivo más aislado y lo señala como `Aislar`.
 * - Spambot: cubre con una zona recta de pasillo y lo señala como `Controlar pasillo`.
 * El resto de enemigos conserva la intención original.
 */
export function adapt(m: Match, u: Unit, intent: Intent): Intent {
  if (u.id === "troll") return adaptTroll(m, u, intent);
  if (u.id === "spambot") return adaptSpambot(m, u, intent);
  return intent;
}
