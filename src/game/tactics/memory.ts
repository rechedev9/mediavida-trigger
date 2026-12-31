import { distance, same, type Board, type Cell, type Intent, type Match, type Unit } from "./types";

const AREA_RADIUS = 1;
const MIN_DAMAGE = 65;
const MAX_DAMAGE = 95;
const EVIDENCE_FLAGS = ["repaired", "record", "answered", "lan-proof", "mystee"] as const;

type Memory = "closed" | "open" | "copy" | "trace" | "legacy";

const NAMES: Record<Memory, string> = {
  closed: "Hilo cerrado",
  open: "Hilo abierto",
  copy: "Copia guardada",
  trace: "Rastro de Mystee",
  legacy: "Bucle de 2005",
};

const BASE_DAMAGE: Record<Memory, number> = {
  closed: 72,
  open: 84,
  copy: 78,
  trace: 76,
  legacy: 68,
};

function hasFlag(flags: Record<string, number>, name: string): boolean {
  const value = flags[name];
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/** Traduce la decisión del hilo (timeline 1..4) a un patrón; sin decisión válida queda el legado. */
function memoryOf(flags: Record<string, number>): Memory {
  const value = flags.timeline;
  if (value === 1) return "closed";
  if (value === 2) return "open";
  if (value === 3) return "copy";
  if (value === 4) return "trace";
  return "legacy";
}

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
  return m.units.filter((unit) => unit.side === "party" && Number.isFinite(unit.hp) && unit.hp > 0);
}

/**
 * Objetivo único reconocible por patrón: el más cercano en las rutas habituales,
 * la copia vigila al de más vitalidad y el rastro sigue al más herido.
 */
function pickSingle(memory: Memory, u: Unit, party: Unit[]): Unit | null {
  let best: Unit | null = null;
  for (const target of party) {
    if (!best) {
      best = target;
      continue;
    }
    if (memory === "copy") {
      if (
        target.maxHp > best.maxHp ||
        (target.maxHp === best.maxHp && distance(u, target) < distance(u, best))
      ) {
        best = target;
      }
    } else if (memory === "trace") {
      if (
        target.hp < best.hp ||
        (target.hp === best.hp && distance(u, target) < distance(u, best))
      ) {
        best = target;
      }
    } else if (distance(u, target) < distance(u, best)) {
      best = target;
    }
  }
  return best;
}

/** El hilo abierto inunda con un 3x3 el grupo que más aliados vivos cubre. */
function planArea(m: Match, u: Unit, party: Unit[]): { cells: Cell[]; victims: Unit[] } | null {
  let best: { cells: Cell[]; victims: Unit[] } | null = null;
  let bestVictims = -1;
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
    if (victims.length > bestVictims || (victims.length === bestVictims && d < bestDistance)) {
      best = { cells, victims };
      bestVictims = victims.length;
      bestDistance = d;
    }
  }
  return best;
}

export function pactReduction(m: Match) {
  if (m.round !== 1 || !m.flags) return 0;
  const support = [
    "agreement:lan:boss",
    "agreement:mafia:boss",
    "agreement:cueva:boss",
    "agreement:lan:s3",
  ].filter((key) => hasFlag(m.flags, key)).length;
  return Math.min(support * 3, damageFor(memoryOf(m.flags), m.flags) - MIN_DAMAGE);
}

function damageFor(memory: Memory, flags: Record<string, number>): number {
  const found = EVIDENCE_FLAGS.reduce((total, name) => total + (hasFlag(flags, name) ? 1 : 0), 0);
  const bonus = Math.min(5, found) * 2;
  return Math.min(MAX_DAMAGE, Math.max(MIN_DAMAGE, BASE_DAMAGE[memory] + bonus));
}

/**
 * Declara sin mutar ni usar azar la apertura de Lagvos según lo que recuerda de
 * la campaña: la decisión del hilo (`timeline` 1 cerrado, 2 abierto, 3 copia,
 * 4 rastro) y las pruebas obtenidas (`repaired`, `record`, `answered`,
 * `lan-proof`, `mystee`), que refuerzan el daño sin salir de 65..95.
 * Los guardados antiguos sin timeline válido usan el patrón de legado.
 * - `open`: 3x3 sobre el grupo que más aliados vivos cubre (`target` null).
 * - `closed`/`copy`/`trace`/`legacy`: objetivo único vivo según su patrón.
 * Sin aliados vivos devuelve la intención con daño 0, `target` null y `cells` vacío.
 */
export function lagvosIntent(m: Match, u: Unit): Intent {
  const flags = m.flags ?? {};
  const memory = memoryOf(flags);
  const name = NAMES[memory];
  const damage = damageFor(memory, flags) - pactReduction(m);
  const party = livingParty(m);
  if (party.length === 0) {
    return { actor: u.key, name, target: null, cells: [], damage: 0 };
  }

  if (memory === "open") {
    const plan = planArea(m, u, party);
    if (plan) {
      return { actor: u.key, name, target: null, cells: plan.cells, damage };
    }
  }

  const target = pickSingle(memory, u, party);
  if (!target) {
    return { actor: u.key, name, target: null, cells: [], damage: 0 };
  }
  return {
    actor: u.key,
    name,
    target: target.key,
    cells: [{ x: target.x, y: target.y }],
    damage,
  };
}
