import { spendAction } from "./budget";
import { nearby } from "./devices";
import { record } from "./history";
import { distance, type Device, type Intent, type Match, type Order, type Unit } from "./types";

const INTERRUPTED_PREFIX = "speaker-interrupt:";

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

/** Clave de bandera que marca a un rival interrumpido en la ronda actual. */
export function interruptedKey(actorKey: string): string {
  return `${INTERRUPTED_PREFIX}${actorKey}`;
}

/**
 * True si el actor fue interrumpido con la megafonía en la ronda actual. La
 * marca caduca sola al avanzar de ronda: el rival vuelve a estar operativo.
 */
export function interrupted(m: Match, actorKey: string): boolean {
  const value = m.flags?.[interruptedKey(actorKey)];
  return (
    typeof value === "number" && Number.isFinite(value) && Math.floor(value) === currentRound(m)
  );
}

/** Devuelve el rival vivo dueño de una carga anunciada válida, o null. */
function chargeActor(m: Match, intent: Intent): Unit | null {
  if (!Number.isFinite(intent.damage) || intent.damage <= 0) return null;
  const actor = m.units.find((unit) => unit.key === intent.actor);
  if (!actor || actor.side !== "enemy" || !alive(actor)) return null;
  if (interrupted(m, actor.key)) return null;
  return actor;
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede usar la megafonía.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!u.action) return "No queda acción disponible.";
  return null;
}

function speakerProblem(m: Match, u: Unit, device: Device): string | null {
  if (!m.devices.includes(device) || device.kind !== "speaker") {
    return "El altavoz ya no está disponible.";
  }
  if (!device.on) return "La megafonía ya se usó; cada altavoz sirve una sola vez.";
  if (distance(u, device) > 1) return "El altavoz ya no está al alcance.";
  return null;
}

function interrupt(m: Match, u: Unit, device: Device, intent: Intent, actor: Unit): boolean {
  if (readiness(m, u) !== null) return false;
  if (speakerProblem(m, u, device) !== null) return false;
  if (!m.intents.includes(intent)) return false;
  if (intent.actor !== actor.key) return false;
  if (chargeActor(m, intent) !== actor) return false;
  if (!spendAction(u)) return false;

  const round = currentRound(m);
  device.on = false;
  m.intents = m.intents.filter((item) => item !== intent);
  m.flags[interruptedKey(actor.key)] = round;
  record(
    m,
    `El altavoz (${device.x},${device.y}) interrumpe ${intent.name} de ${actor.name}: no actuará en la ronda ${round} y seguirá operativo en la ronda ${round + 1}.`,
  );
  return true;
}

/**
 * Órdenes para interrumpir una carga enemiga anunciada desde un altavoz a
 * distancia 1 de `u`. Cada altavoz sirve una sola vez (`device.on` pasa a
 * false) y la interrupción consume la acción principal: retira la intención
 * elegida de `m.intents` y marca al rival solo para la ronda actual, de modo
 * que vuelve a estar operativo en la siguiente. La vista previa no muta el
 * encuentro; si no hay carga válida se ofrece una orden deshabilitada que
 * avisa antes de gastar. `apply` revalida todo y, si falla, no muta nada.
 */
export function speakers(m: Match, u: Unit): Order[] {
  const orders: Order[] = [];
  const devices = nearby(m, u).filter((device) => device.kind === "speaker");

  for (const device of devices) {
    if (!device.on) {
      orders.push({
        label: "Altavoz agotado",
        hint: "La megafonía ya se usó; cada altavoz sirve una sola vez.",
        disabled: true,
        focus: device,
        danger: [],
        apply: () => false,
      });
      continue;
    }

    const charges: Array<{ intent: Intent; actor: Unit }> = [];
    for (const intent of m.intents) {
      const actor = chargeActor(m, intent);
      if (actor) charges.push({ intent, actor });
    }

    if (charges.length === 0) {
      orders.push({
        label: "Interrumpir carga con el altavoz",
        hint: "No hay ninguna carga enemiga anunciada que interrumpir: no se gastará la acción ni la megafonía.",
        disabled: true,
        focus: device,
        danger: [],
        apply: () => false,
      });
      continue;
    }

    const reason = readiness(m, u) ?? speakerProblem(m, u, device);
    for (const { intent, actor } of charges) {
      const disabled = reason !== null;
      const round = currentRound(m);
      const label = `Interrumpir ${intent.name} de ${actor.name}`;
      const effect = `El altavoz (${device.x},${device.y}) interrumpe ${intent.name} de ${actor.name}: no actuará en la ronda ${round} y seguirá operativo en la ronda ${round + 1}. Gasta la acción y la megafonía.`;
      orders.push({
        label,
        hint: disabled ? `${reason} ${effect}` : effect,
        ...(disabled ? { disabled: true } : {}),
        focus: device,
        danger: [],
        apply: () => interrupt(m, u, device, intent, actor),
      });
    }
  }
  return orders;
}
