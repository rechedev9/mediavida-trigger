import { RELAY_FLAG } from "./relay";
import type { Match, Unit } from "./types";

/** Jefes de futuro (IA Suprema) y del núcleo (Lagvos), los únicos que escucha el repetidor. */
const DELAYED_BOSSES = new Set(["ia-suprema", "lagvos"]);

/** Prefijo textual de la amenaza aplazada; no depende del color. */
export const DELAY_SIGNAL = "Repetidor";

function relayActive(m: Match): boolean {
  const value = m.flags[RELAY_FLAG];
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function delayedBoss(m: Match): Unit | null {
  return (
    m.units.find((unit) => unit.side === "enemy" && alive(unit) && DELAYED_BOSSES.has(unit.id)) ??
    null
  );
}

function signalIntent(m: Match, boss: Unit): boolean {
  const intent = m.intents.find((entry) => entry.actor === boss.key);
  if (!intent) return false;
  const prefix = `${DELAY_SIGNAL}: `;
  if (intent.name.startsWith(prefix)) return false;
  intent.name = `${prefix}${intent.name}`;
  return true;
}

/**
 * El repetidor entre 2005 y 2036 solo cambia la apertura de los jefes de
 * futuro y del núcleo. En la ronda inicial y con `tactical-relay` activo,
 * mueve al jefe al final de `order` para que el grupo tenga la primera
 * iniciativa, marca su amenaza con la señal visible `Repetidor: ...` y lo
 * explica en `m.log`. No usa azar, no lee órdenes sin confirmar del jugador y
 * no toca otros jefes, rondas posteriores ni encuentros sin el repetidor.
 * Se llama después de `plan(m)` para que la intención ya esté declarada.
 */
export function delay(m: Match): void {
  if (!relayActive(m)) return;
  if (m.round !== 1) return;
  const boss = delayedBoss(m);
  if (!boss) return;
  if (!Array.isArray(m.order) || m.order.length < 2) return;
  const index = m.order.indexOf(boss.key);
  if (index < 0) return;

  let changed = false;
  if (index !== m.order.length - 1) {
    const rest = m.order.filter((key) => key !== boss.key);
    m.order = [...rest, boss.key];
    changed = true;
  }
  if (signalIntent(m, boss)) changed = true;
  if (changed) {
    m.log.push(`El repetidor retrasa la primera amenaza de ${boss.name}: el grupo actúa antes.`);
  }
}
