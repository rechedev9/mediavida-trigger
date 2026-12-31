import { record } from "./history";
import type { Intent, Match, Order, Unit } from "./types";

/** Fracción máxima del golpe anunciado que evita la reacción Cubrir. */
export const COVER_REDUCTION = 0.5;

/** Prefijo de las banderas que registran una relación de protección activa. */
const COVER_FLAG_PREFIX = "cover:";

const EDGE = "->";

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function roundOf(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

/** Clave de bandera de la relación protector -> protegido en la ronda actual. */
export function coverFlag(protectorKey: string, targetKey: string): string {
  return `${COVER_FLAG_PREFIX}${protectorKey}${EDGE}${targetKey}`;
}

function guardPercent(m: Match, target: Unit): number {
  const raw = m.flags[`guard:${target.key}`];
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(100, raw);
}

/**
 * Daño que evita Cubrir sobre un golpe de `damage`: como máximo
 * `COVER_REDUCTION` del golpe y sin sumarse a la guardia previa (`guardPercent`
 * en porcentaje). Si la guardia ya alcanza o supera el tope, no evita más daño.
 */
export function coverAvoided(damage: number, guardValue = 0): number {
  if (!Number.isFinite(damage) || damage <= 0) return 0;
  const guard = Number.isFinite(guardValue) && guardValue > 0 ? Math.min(1, guardValue / 100) : 0;
  const extra = Math.max(0, COVER_REDUCTION - guard);
  if (extra <= 0) return 0;
  return Math.min(Math.round(damage), Math.round(damage * extra));
}

type CoverEdge = { from: string; to: string };

function parseEdge(key: string): CoverEdge | null {
  if (!key.startsWith(COVER_FLAG_PREFIX)) return null;
  const rest = key.slice(COVER_FLAG_PREFIX.length);
  const at = rest.indexOf(EDGE);
  if (at <= 0 || at + EDGE.length >= rest.length) return null;
  return { from: rest.slice(0, at), to: rest.slice(at + EDGE.length) };
}

function activeTargets(m: Match, from: string): string[] {
  const round = roundOf(m);
  const out: string[] = [];
  for (const [key, value] of Object.entries(m.flags)) {
    if (!Number.isFinite(value) || value !== round) continue;
    const edge = parseEdge(key);
    if (edge && edge.from === from) out.push(edge.to);
  }
  return out;
}

/** True si añadir protector -> protegido cerraría un ciclo de protecciones. */
function createsCycle(m: Match, protectorKey: string, targetKey: string): boolean {
  if (protectorKey === targetKey) return true;
  const seen = new Set<string>();
  const pending = [targetKey];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) continue;
    if (current === protectorKey) return true;
    if (seen.has(current)) continue;
    seen.add(current);
    pending.push(...activeTargets(m, current));
  }
  return false;
}

function eligibleUser(m: Match, u: Unit): boolean {
  return (
    m.units.includes(u) && m.order[0] === u.key && u.side === "party" && alive(u) && u.reaction
  );
}

function livingAlly(m: Match, key: string, user: Unit): Unit | null {
  const target = m.units.find((unit) => unit.key === key);
  if (!target || target === user || target.side !== "party" || !alive(target)) return null;
  return target;
}

function livingEnemyActor(m: Match, key: string): Unit | null {
  const actor = m.units.find((unit) => unit.key === key);
  if (!actor || actor.side !== "enemy" || !alive(actor)) return null;
  return actor;
}

function validDamage(intent: Intent): boolean {
  return Number.isFinite(intent.damage) && intent.damage > 0;
}

function guardNote(guard: number): string {
  if (guard <= 0) return "";
  return ` No se acumula con la guardia ${guard}%: la reducción total no pasa del ${COVER_REDUCTION * 100}%.`;
}

function applyCover(m: Match, u: Unit, intent: Intent, targetKey: string): boolean {
  if (!eligibleUser(m, u)) return false;
  if (!m.intents.includes(intent) || intent.target !== targetKey) return false;
  if (!validDamage(intent)) return false;
  const target = livingAlly(m, targetKey, u);
  if (!target) return false;
  const actor = livingEnemyActor(m, intent.actor);
  if (!actor) return false;
  if (createsCycle(m, u.key, target.key)) return false;
  const guard = guardPercent(m, target);
  const avoided = coverAvoided(intent.damage, guard);
  if (avoided <= 0) return false;

  u.reaction = false;
  intent.damage = Math.max(0, intent.damage - avoided);
  m.flags[coverFlag(u.key, target.key)] = roundOf(m);
  record(
    m,
    `${u.name} cubre a ${target.name}: evita ${avoided} de daño de ${actor.name} (${intent.name}), como curar ${avoided} PV.`,
  );
  return true;
}

/**
 * Órdenes de la reacción Cubrir: por cada aliado vivo amenazado por un golpe
 * dirigido inmediato (`intent.target` con clave, actor enemigo vivo y daño
 * positivo) devuelve una orden que gasta la reacción de `u` y reduce
 * `Intent.damage` en el daño evitado. La reducción está limitada a
 * `COVER_REDUCTION` y no se acumula con `guard:<clave>`: la total nunca supera
 * ese tope. La vista previa no muta nada; al aplicar se revalidan estado,
 * reacción, guardia y ausencia de ciclo. No se cubre desde KO, ni a uno mismo,
 * ni a caídos, y las protecciones de la ronda no pueden formar un ciclo.
 */
export function protect(m: Match, u: Unit): Order[] {
  if (!eligibleUser(m, u)) return [];

  const orders: Order[] = [];
  for (const intent of m.intents) {
    if (intent.target === null || !validDamage(intent)) continue;
    const target = livingAlly(m, intent.target, u);
    if (!target) continue;
    const actor = livingEnemyActor(m, intent.actor);
    if (!actor) continue;

    const guard = guardPercent(m, target);
    const avoided = coverAvoided(intent.damage, guard);
    const cycle = createsCycle(m, u.key, target.key);
    const reason = cycle
      ? "No puede formarse una cadena circular de protección."
      : avoided <= 0
        ? guard >= COVER_REDUCTION * 100
          ? "La guardia ya cubre todo lo que evitaría Cubrir; no se acumula."
          : "El golpe anunciado no tiene daño suficiente para cubrir."
        : null;
    const disabled = reason !== null;
    const after = Math.max(0, intent.damage - avoided);
    const detail =
      avoided > 0
        ? `Evita ${avoided} de daño a ${target.name} del golpe de ${actor.name} (${intent.name}): ${intent.damage} -> ${after}. Equivale a curar ${avoided} PV.${guardNote(guard)}`
        : `Evitaría 0 de daño a ${target.name} del golpe de ${actor.name} (${intent.name}, ${intent.damage}).${guardNote(guard)}`;
    const hint = disabled ? `${reason} ${detail}` : `Gasta la reacción de ${u.name}. ${detail}`;

    orders.push({
      label: `Cubrir a ${target.name}`,
      hint,
      ...(disabled ? { disabled: true } : {}),
      focus: { x: target.x, y: target.y },
      apply: () => applyCover(m, u, intent, target.key),
    });
  }
  return orders;
}
