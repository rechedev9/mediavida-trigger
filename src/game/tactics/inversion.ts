import { record } from "./history";
import type { Match, Unit } from "./types";

const MODE_INVERT = 1;
const MODE_DELAY = 2;
const PENDING_ROUND_FLAG = "inversion-round";
const PENDING_MODE_FLAG = "inversion-mode";
const BUMPED_FLAG = "bumped";

type Mode = typeof MODE_INVERT | typeof MODE_DELAY;

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function unitMap(m: Match): Map<string, Unit> {
  const byKey = new Map<string, Unit>();
  for (const unit of m.units) {
    if (!byKey.has(unit.key)) byKey.set(unit.key, unit);
  }
  return byKey;
}

function dedupe(keys: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const key of keys) {
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function livingOrder(keys: readonly string[], byKey: Map<string, Unit>): string[] {
  return dedupe(keys).filter((key) => {
    const unit = byKey.get(key);
    return !unit || alive(unit);
  });
}

/** Rondas impares: invierte la cola; pares: retrasa al siguiente aliado. */
function modeForRound(round: number): Mode {
  const value = Number.isFinite(round) ? Math.abs(Math.trunc(round)) : 1;
  return value % 2 === 1 ? MODE_INVERT : MODE_DELAY;
}

function delayIndex(keys: readonly string[], byKey: Map<string, Unit>): number {
  if (keys.length < 2) return -1;
  for (let index = 0; index < keys.length - 1; index++) {
    const key = keys[index];
    if (!key) continue;
    if (byKey.get(key)?.side === "party") return index;
  }
  return 0;
}

function alter(
  keys: readonly string[],
  mode: Mode,
  byKey: Map<string, Unit>,
): { keys: string[]; delayed: string | null } {
  const out = [...keys];
  if (out.length < 2) return { keys: out, delayed: null };
  if (mode === MODE_INVERT) return { keys: out.toReversed(), delayed: null };

  const index = delayIndex(out, byKey);
  if (index < 0 || index >= out.length - 1) return { keys: out, delayed: null };
  const [target] = out.splice(index, 1);
  if (target === undefined) return { keys: out, delayed: null };
  out.push(target);
  return { keys: out, delayed: target };
}

function sameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

function label(byKey: Map<string, Unit>, key: string): string {
  return byKey.get(key)?.name ?? key;
}

function orderText(byKey: Map<string, Unit>, keys: readonly string[]): string {
  return keys.map((key) => label(byKey, key)).join(" > ");
}

function lagvosIndex(order: readonly string[], byKey: Map<string, Unit>): number {
  for (let index = 0; index < order.length; index++) {
    const key = order[index];
    if (!key) continue;
    const unit = byKey.get(key);
    if (unit && unit.id === "lagvos" && alive(unit)) return index;
  }
  return -1;
}

/**
 * Anuncia al inicio de la ronda la alteración que Lagvos aplicará al terminar
 * su turno: en rondas impares invertirá el orden de las unidades que quedan
 * detrás de él y en pares retrasará al siguiente aliado. El historial indica
 * el orden resultante y que un Bump del grupo puede contrarrestarlo. No toca
 * `m.order`, ni las reservas o presupuestos; solo guarda el aviso pendiente.
 * Sin Lagvos vivo o con menos de dos unidades detrás no anuncia nada.
 */
export function announce(m: Match): void {
  delete m.flags[PENDING_ROUND_FLAG];
  delete m.flags[PENDING_MODE_FLAG];

  const byKey = unitMap(m);
  const order = livingOrder(m.order, byKey);
  const index = lagvosIndex(order, byKey);
  if (index < 0) return;

  const tail = order.slice(index + 1);
  if (tail.length < 2) return;

  const mode = modeForRound(m.round);
  const altered = alter(tail, mode, byKey);
  if (sameOrder(tail, altered.keys)) return;

  const preview = [...order.slice(0, index + 1), ...altered.keys];
  const text = orderText(byKey, preview);
  m.flags[PENDING_ROUND_FLAG] = m.round;
  m.flags[PENDING_MODE_FLAG] = mode;

  if (mode === MODE_INVERT) {
    record(m, `Lagvos anuncia una inversión del orden: ${text}. Un Bump puede contrarrestarla.`);
  } else {
    const name = altered.delayed ? label(byKey, altered.delayed) : "el siguiente aliado";
    record(m, `Lagvos retrasará a ${name}: ${text}. Un Bump puede contrarrestarlo.`);
  }
}

/**
 * Aplica la alteración anunciada justo después de que Lagvos termine su turno.
 * Si el grupo usó Bump en esta ronda (`flags.bumped === round`), el efecto se
 * cancela y se explica en el historial. Conserva claves únicas y el estado
 * `reserved` de cada unidad; cada aviso se consume una sola vez y no modifica
 * nada si falta o es de otra ronda.
 */
export function invert(m: Match): void {
  const pendingRound = m.flags[PENDING_ROUND_FLAG];
  const pendingMode = m.flags[PENDING_MODE_FLAG];
  delete m.flags[PENDING_ROUND_FLAG];
  delete m.flags[PENDING_MODE_FLAG];
  if (pendingRound !== m.round) return;

  const mode: Mode =
    pendingMode === MODE_INVERT || pendingMode === MODE_DELAY ? pendingMode : modeForRound(m.round);
  const byKey = unitMap(m);
  const current = livingOrder(m.order, byKey);

  if (m.flags[BUMPED_FLAG] === m.round) {
    m.order = current;
    record(
      m,
      mode === MODE_INVERT
        ? "El Bump del grupo contrarresta la inversión de Lagvos."
        : "El Bump del grupo contrarresta el retraso de Lagvos.",
    );
    return;
  }

  const altered = alter(current, mode, byKey);
  m.order = altered.keys;
  if (sameOrder(current, altered.keys)) {
    record(m, "Lagvos no altera el orden: no quedan suficientes unidades.");
    return;
  }

  const text = orderText(byKey, altered.keys);
  if (mode === MODE_INVERT) {
    record(m, `Lagvos invierte el orden: ${text}.`);
    return;
  }
  const target = altered.delayed ? byKey.get(altered.delayed) : undefined;
  const name = altered.delayed ? label(byKey, altered.delayed) : "el siguiente aliado";
  const reserve = target?.reserved ? " Conserva su reserva de combo." : "";
  record(m, `Lagvos retrasa a ${name}: ${text}.${reserve}`);
}
