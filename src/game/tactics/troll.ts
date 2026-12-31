import { powered } from "./power";
import { type Cell, type Intent, type Match, type Unit, same } from "./types";

const FLAME_NAME = "Flame masivo";
const ZASCA_NAME = "Zasca gigante";
const FLAME_POWER = 1;
const ZASCA_POWER = 1.4;
const MAX_DAMAGE = 9999;
const UNPOWERED_FACTOR = 0.5;

/** Pasillo central de la LAN en coordenadas de mundo (tablero 16x9 alrededor del jefe). */
export const FLAME_AREA = { left: 12, right: 17, top: 6, bottom: 9 } as const;

function inside(board: Match["board"], p: Cell): boolean {
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function flameCells(m: Match): Cell[] {
  const cells: Cell[] = [];
  for (let y = FLAME_AREA.top; y <= FLAME_AREA.bottom; y++) {
    for (let x = FLAME_AREA.left; x <= FLAME_AREA.right; x++) {
      const p = { x, y };
      if (!inside(m.board, p)) continue;
      if (m.board.terrain(p) === "wall") continue;
      cells.push(p);
    }
  }
  return cells;
}

function estimateDamage(u: Unit, kind: "physical" | "magic", power: number, target: Unit): number {
  const raw =
    kind === "physical" ? u.stats.fuerza * 2 + u.level * 1.5 : u.stats.magia * 2.2 + u.level * 1.5;
  const defense = kind === "physical" ? target.stats.aguante : target.stats.defMagica;
  const mitigation = 60 / (60 + Math.max(0, defense) * 1.5);
  const base = raw * Math.max(0, power) * mitigation;
  if (!Number.isFinite(base) || base <= 0) return 0;
  return Math.min(MAX_DAMAGE, Math.max(1, Math.round(base)));
}

function nearestTarget(u: Unit, party: Unit[]): Unit | null {
  let best: Unit | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const target of party) {
    const d = Math.abs(u.x - target.x) + Math.abs(u.y - target.y);
    if (d < bestDistance) {
      best = target;
      bestDistance = d;
    }
  }
  return best;
}

/**
 * Declara sin azar la acción del Gran Troll: en rondas impares (empezando en 1)
 * anuncia Flame masivo sobre el pasillo fijo, y en pares Zasca gigante dirigido
 * al aliado vivo más cercano. El daño declarado es siempre base sin reducción;
 * `trollDamage` aplica la reducción al resolver. No muta `m`.
 */
export function trollIntent(m: Match, u: Unit): Intent {
  const round = Number.isFinite(m.round) ? Math.max(1, Math.floor(m.round)) : 1;
  const party = m.units.filter(
    (unit) => unit.side === "party" && Number.isFinite(unit.hp) && unit.hp > 0,
  );

  if (round % 2 === 1) {
    const cells = flameCells(m);
    const flame: Intent = { actor: u.key, name: FLAME_NAME, target: null, cells, damage: 0 };
    const victims = party.filter((unit) => cells.some((cell) => same(cell, unit)));
    // Se declara siempre el daño base sin reducir. Si no hay nadie en el área,
    // se estima con los aliados vivos para que entrar después siga siendo dañino.
    const pool = victims.length > 0 ? victims : party;
    if (pool.length === 0) return flame;
    const total = pool.reduce(
      (sum, victim) => sum + estimateDamage(u, "magic", FLAME_POWER, victim),
      0,
    );
    return { ...flame, damage: Math.max(1, Math.round(total / pool.length)) };
  }

  const target = nearestTarget(u, party);
  if (!target) {
    return { actor: u.key, name: ZASCA_NAME, target: null, cells: [], damage: 0 };
  }
  const zasca: Intent = {
    actor: u.key,
    name: ZASCA_NAME,
    target: target.key,
    cells: [{ x: target.x, y: target.y }],
    damage: 0,
  };
  const base = estimateDamage(u, "physical", ZASCA_POWER, target);
  return { ...zasca, damage: base };
}

/**
 * Daño determinista de una intención del Troll sobre `target`:
 * - Zasca dirigido: usa `base` completo, sin depender de la zona.
 * - Flame masivo: 0 fuera de `i.cells`; dentro, `base` si `powered` confirma
 *   corriente en la casilla y la mitad (mínimo 1) si su fila y mitad están apagadas.
 */
export function trollDamage(m: Match, i: Intent, target: Unit, base: number): number {
  if (!Number.isFinite(base) || base <= 0) return 0;
  const amount = Math.min(MAX_DAMAGE, Math.round(base));
  if (i.name !== FLAME_NAME) return amount;
  if (!i.cells.some((cell) => same(cell, target))) return 0;
  const factor = powered(m, target) ? 1 : UNPOWERED_FACTOR;
  return Math.min(MAX_DAMAGE, Math.max(1, Math.round(amount * factor)));
}
