import { trollIntent } from "./troll";
import { same, type Intent, type Match, type Order, type Unit } from "./types";

/** Número de respuestas del hilo; si el flag no existe se cuentan los aliados vivos. */
export const REPLIES_FLAG = "thread-replies";
/** Provocaciones ignoradas por el grupo en este encuentro. */
export const IGNORED_FLAG = "audience:ignored";

const MAX_DAMAGE = 9999;
const IGNORE_LABEL = "Ignorar provocaciones";

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function livingParty(m: Match): Unit[] {
  return m.units.filter((unit) => unit.side === "party" && alive(unit));
}

function boss(m: Match): Unit | null {
  return m.units.find((unit) => unit.id === "gran-troll" && alive(unit)) ?? null;
}

function replies(m: Match): number {
  const explicit = m.flags[REPLIES_FLAG];
  if (typeof explicit === "number" && Number.isFinite(explicit)) {
    return Math.max(0, Math.floor(explicit));
  }
  return livingParty(m).length;
}

function ignored(m: Match): number {
  const value = m.flags[IGNORED_FLAG];
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return 0;
  return Math.floor(value);
}

function powerStrips(m: Match): Match["devices"] {
  return m.devices.filter((device) => device.kind === "power");
}

function connectedCrts(m: Match): number {
  return powerStrips(m).filter((device) => device.on).length;
}

/**
 * Audiencia actual del Gran Troll: respuestas del hilo más CRT con corriente,
 * menos las provocaciones que el grupo haya ignorado. Nunca es negativa.
 */
export function audienceCount(m: Match): number {
  return Math.max(0, replies(m) + connectedCrts(m) - ignored(m));
}

/** Audiencia máxima posible en este encuentro (todas las respuestas y regletas encendidas). */
function audiencePotential(m: Match): number {
  return Math.max(0, replies(m) + powerStrips(m).length);
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (u.side !== "party") return "Solo el grupo puede ignorar al Troll.";
  if (m.order[0] !== u.key) return "No es el turno de esta unidad.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!u.action) return "Ya has gastado la acción.";
  if (!boss(m)) return "El Gran Troll ya no está en combate.";
  return null;
}

/**
 * Orden de foro para ignorar las provocaciones del Gran Troll: gasta la acción
 * principal y reduce en uno su audiencia. No muta `m` al construir las opciones;
 * `apply` revalida turno, acción y audiencia antes de confirmar.
 */
export function audience(m: Match, u: Unit): Order[] {
  if (readiness(m, u) !== null) return [];
  const troll = boss(m);
  if (!troll) return [];
  const count = audienceCount(m);
  const disabled = count <= 0;
  const hint = disabled
    ? "El Troll ya no tiene audiencia que perder."
    : `Gasta la acción: su audiencia baja de ${count} a ${count - 1} y sus provocaciones pierden fuerza.`;
  return [
    {
      label: IGNORE_LABEL,
      hint,
      ...(disabled ? { disabled: true } : {}),
      focus: { x: troll.x, y: troll.y },
      apply: () => {
        if (readiness(m, u) !== null) return false;
        if (audienceCount(m) <= 0) return false;
        u.action = false;
        m.flags[IGNORED_FLAG] = ignored(m) + 1;
        return true;
      },
    },
  ];
}

function scaleDamage(damage: number, audienceNow: number, potential: number): number {
  if (!Number.isFinite(damage) || damage <= 0) return 0;
  const ratio = potential > 0 ? Math.min(1, Math.max(0, audienceNow / potential)) : 0;
  const factor = 0.5 + ratio;
  const scaled = Math.round(damage * factor);
  return Math.min(MAX_DAMAGE, Math.max(1, scaled));
}

function copyIntent(intent: Intent, source: Intent): void {
  intent.name = source.name;
  intent.target = source.target;
  intent.cells = source.cells.map((cell) => ({ x: cell.x, y: cell.y }));
  intent.damage = source.damage;
}

function hasVictim(m: Match, intent: Intent): boolean {
  return livingParty(m).some((unit) => intent.cells.some((cell) => same(cell, unit)));
}

/**
 * Ajusta de forma determinista las intenciones ya declaradas por `plan(m)` para
 * el Gran Troll según la audiencia actual:
 * - La fuerza de la provocación escala con la audiencia (0,5× sin audiencia,
 *   hasta 1,5× con todas las respuestas y CRT conectados).
 * - Si se ha reducido la audiencia (ignorar o desconectar cualquier regleta),
 *   alterna el patrón: cambia Flame masivo por Zasca gigante o al contrario.
 * - Sin audiencia sigue lanzando una provocación de al menos 1 de daño; nunca
 *   deja intenciones vacías ni bloquea el ataque directo a la unidad.
 * No consulta azar y solo muta las intenciones del Troll en `m.intents`.
 */
export function amplify(m: Match): void {
  const troll = boss(m);
  if (!troll) return;
  const audienceNow = audienceCount(m);
  const potential = audiencePotential(m);
  const reduced = audienceNow < potential;
  const trollIntents = m.intents.filter((intent) => intent.actor === troll.key);
  if (trollIntents.length === 0) return;

  let flame: Intent | null = null;
  let zasca: Intent | null = null;
  if (reduced) {
    const probe = { ...m, round: 1 };
    flame = trollIntent(probe, troll);
    zasca = trollIntent({ ...probe, round: 2 }, troll);
  }

  for (const intent of trollIntents) {
    if (reduced) {
      const isFlame = intent.name.toLowerCase().includes("flame");
      const alternate = isFlame ? zasca : flame;
      // No sustituyas por un patrón que deje sin víctimas a la fiesta.
      if (alternate && hasVictim(m, alternate)) copyIntent(intent, alternate);
    }
    intent.damage = scaleDamage(intent.damage, audienceNow, potential);
  }
}
