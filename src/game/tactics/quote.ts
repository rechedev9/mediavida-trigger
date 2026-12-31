import { ELEMENT_NAMES, type Element } from "../../data/types";
import { spendAction } from "./budget";
import type { Match, Order, Unit } from "./types";

/** Parte del daño original que repite una cita. */
const QUOTE_SHARE = 0.5;

/** Porcentaje legible de la potencia que repite una cita. */
const QUOTE_PERCENT = 50;

const QUOTE_ROUND_FLAG = "quote:round";
const QUOTE_DAMAGE_FLAG = "quote:damage";
const QUOTE_ELEMENT_FLAG = "quote:element";
export const QUOTE_USED_FLAG = "quote:used-round";

const ACTOR_PREFIX = "quote:actor:";
const TARGET_PREFIX = "quote:target:";

const ELEMENT_CODE: Record<Element, number> = {
  fuego: 1,
  hielo: 2,
  rayo: 3,
  sombra: 4,
};

const CODE_ELEMENT: Record<number, Element> = {
  1: "fuego",
  2: "hielo",
  3: "rayo",
  4: "sombra",
};

type QuoteRecord = {
  actorKey: string;
  targetKey: string;
  damage: number;
  element: Element | null;
  round: number;
};

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

function positive(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function markedKey(flags: Record<string, number>, prefix: string): string | null {
  const keys = Object.keys(flags).filter((key) => key.startsWith(prefix) && positive(flags[key]));
  if (keys.length !== 1) return null;
  const key = keys[0]?.slice(prefix.length);
  return key ? key : null;
}

function clearPrefix(flags: Record<string, number>, prefix: string): void {
  for (const key of Object.keys(flags)) {
    if (key.startsWith(prefix)) delete flags[key];
  }
}

function mark(flags: Record<string, number>, prefix: string, key: string): void {
  clearPrefix(flags, prefix);
  flags[`${prefix}${key}`] = 1;
}

function elementCode(element: Element | null): number | null {
  if (element === null) return 0;
  return ELEMENT_CODE[element] ?? null;
}

function parseElement(code: number): Element | null | undefined {
  if (code === 0) return null;
  return CODE_ELEMENT[code];
}

function readRecord(m: Match): QuoteRecord | null {
  if (!m.flags) return null;
  const rawRound = m.flags[QUOTE_ROUND_FLAG];
  const rawDamage = m.flags[QUOTE_DAMAGE_FLAG];
  const rawElement = m.flags[QUOTE_ELEMENT_FLAG];
  if (!Number.isInteger(rawRound) || (rawRound ?? 0) < 1) return null;
  if (!positive(rawDamage)) return null;
  if (!Number.isInteger(rawElement)) return null;
  const element = parseElement(rawElement ?? -1);
  if (element === undefined) return null;
  const actorKey = markedKey(m.flags, ACTOR_PREFIX);
  const targetKey = markedKey(m.flags, TARGET_PREFIX);
  if (!actorKey || !targetKey) return null;
  const round = Math.floor(rawRound ?? 0);
  return {
    actorKey,
    targetKey,
    damage: Math.max(1, Math.round(rawDamage ?? 0)),
    element,
    round,
  };
}

function activeRecord(m: Match): QuoteRecord | null {
  const record = readRecord(m);
  if (!record) return null;
  if (record.round !== currentRound(m)) return null;
  const actor = m.units.find((unit) => unit.key === record.actorKey && unit.side === "party");
  const target = m.units.find(
    (unit) => unit.key === record.targetKey && unit.side === "enemy" && alive(unit),
  );
  if (!actor || !target) return null;
  return record;
}

function usedThisRound(m: Match): boolean {
  const raw = m.flags[QUOTE_USED_FLAG];
  return Number.isInteger(raw) && raw === currentRound(m);
}

/** Daño entero de una cita a partir del daño positivo registrado; nunca baja de 1. */
export function quoteDamage(damage: number): number {
  if (!Number.isFinite(damage) || damage <= 0) return 0;
  return Math.max(1, Math.round(damage * QUOTE_SHARE));
}

/**
 * Registra la última técnica ofensiva aliada para que otra unidad pueda citarla
 * durante la misma ronda. Ignora llamadas sin daño positivo, elementos
 * desconocidos, unidades ajenas al encuentro, acciones enemigas y blancos
 * aliados (curas, resurrecciones, objetos o apoyos). No muta unidades ni cobra
 * acciones: solo sustituye el registro numérico de la cita.
 */
export function remember(
  m: Match,
  u: Unit,
  target: Unit,
  damage: number,
  element: Element | null,
): void {
  if (!m.flags) return;
  if (!m.units.includes(u) || !m.units.includes(target)) return;
  if (u.side !== "party" || target.side !== "enemy" || u === target) return;
  if (!alive(u) || !Number.isFinite(target.hp)) return;
  const code = elementCode(element);
  if (code === null) return;
  if (!Number.isFinite(damage) || damage <= 0) return;
  const round = currentRound(m);
  m.flags[QUOTE_ROUND_FLAG] = round;
  m.flags[QUOTE_DAMAGE_FLAG] = Math.max(1, Math.round(damage));
  m.flags[QUOTE_ELEMENT_FLAG] = code;
  mark(m.flags, ACTOR_PREFIX, u.key);
  mark(m.flags, TARGET_PREFIX, target.key);
}

function elementText(element: Element | null): string {
  return element ? ELEMENT_NAMES[element] : "Físico";
}

function blocker(
  m: Match,
  u: Unit,
  record: QuoteRecord,
): { label: string; hint: string; disabled: true } | null {
  if (m.order[0] !== u.key) {
    return {
      label: "Cita",
      hint: "No es el turno de esta unidad.",
      disabled: true,
    };
  }
  if (!alive(u)) {
    return {
      label: "Cita",
      hint: "La unidad está fuera de combate.",
      disabled: true,
    };
  }
  if (usedThisRound(m)) {
    return {
      label: "Cita caducada",
      hint: `La cita de ${elementText(record.element)} ya se usó en esta ronda.`,
      disabled: true,
    };
  }
  if (!u.action) {
    return {
      label: "Cita",
      hint: "No queda acción principal para citar.",
      disabled: true,
    };
  }
  return null;
}

/**
 * Orden de cita disponible para `u`: repite la mitad del daño de la última
 * técnica ofensiva aliada de la ronda, conserva su elemento en la etiqueta y
 * gasta la acción principal. La previsión no muta el Match ni usa azar.
 * Devuelve un único orden (activo o deshabilitado con el motivo) o una lista
 * vacía si no hay cita vigente, el blanco ya cayó o la cita caducó al cambiar
 * de ronda. Al aplicarse, la cita caduca: no se genera otra cita y no se puede
 * volver a usar en la misma ronda.
 */
export function quotes(m: Match, u: Unit): Order[] {
  if (!m.flags) return [];
  if (u.side !== "party" || !m.units.includes(u)) return [];
  const record = activeRecord(m);
  if (!record) return [];
  const target = m.units.find((unit) => unit.key === record.targetKey && unit.side === "enemy");
  if (!target || !alive(target)) return [];
  const actor = m.units.find((unit) => unit.key === record.actorKey && unit.side === "party");
  if (!actor) return [];
  const amount = quoteDamage(record.damage);
  if (amount <= 0) return [];
  const blocked = blocker(m, u, record);
  const label = blocked?.label ?? `Cita de ${actor.name} (${elementText(record.element)})`;
  const hint =
    blocked?.hint ??
    `Repite ${QUOTE_PERCENT}% (${amount}) del daño de ${actor.name} sobre ${target.name}. Gasta la acción principal; una vez por ronda.`;
  const snapshot = { ...record };
  return [
    {
      label,
      hint,
      ...(blocked ? { disabled: true } : {}),
      focus: { x: target.x, y: target.y },
      apply: () => {
        if (blocked) return false;
        const current = blocker(m, u, snapshot);
        if (current) return false;
        const live = activeRecord(m);
        if (!live) return false;
        if (
          live.actorKey !== snapshot.actorKey ||
          live.targetKey !== snapshot.targetKey ||
          live.damage !== snapshot.damage ||
          live.element !== snapshot.element ||
          live.round !== snapshot.round
        ) {
          return false;
        }
        const currentTarget = m.units.find(
          (unit) => unit.key === live.targetKey && unit.side === "enemy",
        );
        if (!currentTarget || !alive(currentTarget)) return false;
        if (!spendAction(u)) return false;
        const freeze = quoteDamage(live.damage);
        currentTarget.hp = Math.max(0, currentTarget.hp - freeze);
        m.flags[QUOTE_USED_FLAG] = currentRound(m);
        return true;
      },
    },
  ];
}
