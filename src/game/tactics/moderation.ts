import { ENEMIES } from "../../data/enemies";
import { spendAction } from "./budget";
import {
  distance,
  same,
  type Board,
  type Cell,
  type Intent,
  type Match,
  type Order,
  type Unit,
} from "./types";

/** Prefijo de la bandera que guarda la ronda de regreso de una unidad baneada. */
const BAN_PREFIX = "mod:ban:";

/** Prefijo de la bandera que impide volver a banear en la ronda siguiente. */
const BAN_COOLDOWN_PREFIX = "mod:cooldown:";

/** Clave de bandera con la ronda de inicio en la que vuelve la unidad baneada. */
export function banFlag(key: string): string {
  return `${BAN_PREFIX}${key}`;
}

/** Clave de bandera con la ronda a partir de la cual se puede volver a banear. */
export function banCooldownFlag(key: string): string {
  return `${BAN_COOLDOWN_PREFIX}${key}`;
}

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

function isBoss(unit: Unit): boolean {
  return ENEMIES[unit.id]?.boss === true;
}

function numericFlag(m: Match, key: string): number | null {
  const value = m.flags[key];
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.floor(value);
}

/** Ronda de regreso si el ban sigue activo; `null` si no hay ban vigente. */
export function bannedUntil(m: Match, unit: Unit): number | null {
  const until = numericFlag(m, banFlag(unit.key));
  if (until === null || until <= currentRound(m)) return null;
  return until;
}

/** True mientras la unidad siga apartada por un Ban temporal vigente. */
export function isBanned(m: Match, unit: Unit): boolean {
  return alive(unit) && bannedUntil(m, unit) !== null;
}

/** Ronda en la que vuelve a estar disponible para banear, o `null` si no hay espera. */
export function banCooldownUntil(m: Match, unit: Unit): number | null {
  const until = numericFlag(m, banCooldownFlag(unit.key));
  if (until === null || until <= currentRound(m)) return null;
  return until;
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (u.side !== "party") return "Solo el grupo puede moderar.";
  if (!alive(u)) return "La unidad est\u00e1 fuera de combate.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede moderar.";
  if (!u.action) return "No queda acci\u00f3n disponible.";
  return null;
}

function intentActor(m: Match, intent: Intent): Unit | undefined {
  return m.units.find((unit) => unit.key === intent.actor && unit.side === "enemy" && alive(unit));
}

function intentFocus(m: Match, intent: Intent): Cell | undefined {
  const cell = intent.cells[0];
  if (cell) return { x: cell.x, y: cell.y };
  const target =
    intent.target === null ? undefined : m.units.find((unit) => unit.key === intent.target);
  if (target) return { x: target.x, y: target.y };
  const actor = m.units.find((unit) => unit.key === intent.actor);
  if (actor) return { x: actor.x, y: actor.y };
  return undefined;
}

function banProblem(m: Match, target: Unit): string | null {
  if (target.side !== "enemy") return "Ban temporal solo se aplica a rivales.";
  if (!alive(target)) return "El rival ya está fuera de combate.";
  if (isBoss(target)) {
    return `Inmune: ${target.name} es un jefe y no puede ser baneado.`;
  }
  const until = bannedUntil(m, target);
  if (until !== null) {
    return `Ya está baneado: vuelve al inicio de la ronda ${until}.`;
  }
  const cooldown = banCooldownUntil(m, target);
  if (cooldown !== null) {
    return `No se puede encadenar el ban: ${target.name} vuelve a estar disponible en la ronda ${cooldown}.`;
  }
  return null;
}

/**
 * Órdenes de moderación para la unidad activa `u`:
 * - Borrar mensaje cancela una intención enemiga pendiente (`m.intents`) sin
 *   dañar ni apartar al rival. Gasta la acción principal al confirmar.
 * - Ban temporal aparta hasta el inicio de la próxima ronda a un rival menor:
 *   lo saca de `m.order`, retira su intención pendiente y lo devuelve a una
 *   casilla válida en `restoreBans`. No toca PV ni elimina unidades.
 * Los jefes muestran su inmunidad en la lista como órdenes deshabilitadas antes
 * de elegir; tampoco se puede encadenar un ban sobre el mismo rival. La vista
 * previa no muta `m` ni `u` y no usa azar.
 */
export function moderation(m: Match, u: Unit): Order[] {
  if (u.side !== "party") return [];
  const actorProblem = readiness(m, u);
  const orders: Order[] = [];

  for (const intent of m.intents) {
    const actor = intentActor(m, intent);
    if (!actor) continue;
    const immune = isBoss(actor);
    const immuneNote = `Inmune: no se puede borrar el mensaje de un jefe (${actor.name}).`;
    const actionNote = `Cancela la intención pendiente «${intent.name}» de ${actor.name}. Gasta la acción principal.`;
    const note = immune ? immuneNote : actionNote;
    const hint = actorProblem ? `${actorProblem} ${note}` : note;
    const disabled = actorProblem !== null || immune;
    const focus = intentFocus(m, intent);
    orders.push({
      label: `Borrar mensaje: ${intent.name} (${actor.name})`,
      hint,
      ...(disabled ? { disabled: true } : {}),
      ...(focus ? { focus } : {}),
      apply: () => {
        if (readiness(m, u) !== null) return false;
        if (!m.units.includes(actor) || !alive(actor)) return false;
        if (isBoss(actor)) return false;
        if (!m.intents.includes(intent)) return false;
        if (!spendAction(u)) return false;
        m.intents = m.intents.filter((item) => item !== intent);
        return true;
      },
    });
  }

  const seen = new Set<string>();
  const round = currentRound(m);
  for (const target of m.units) {
    if (target.side !== "enemy" || !alive(target) || seen.has(target.key)) continue;
    seen.add(target.key);
    const targetProblem = banProblem(m, target);
    const actionNote = `Aparta a ${target.name} hasta la ronda ${round + 1}: vuelve a una casilla válida y no actúa este turno. Gasta la acción principal.`;
    const note = targetProblem ?? actionNote;
    const hint = actorProblem ? `${actorProblem} ${note}` : note;
    const disabled = actorProblem !== null || targetProblem !== null;
    orders.push({
      label: `Ban temporal (${target.name})`,
      hint,
      ...(disabled ? { disabled: true } : {}),
      focus: { x: target.x, y: target.y },
      apply: () => {
        if (readiness(m, u) !== null) return false;
        if (!m.units.includes(target)) return false;
        if (banProblem(m, target) !== null) return false;
        if (!spendAction(u)) return false;
        const now = currentRound(m);
        m.flags[banFlag(target.key)] = now + 1;
        m.flags[banCooldownFlag(target.key)] = now + 2;
        m.order = m.order.filter((key) => key !== target.key);
        m.intents = m.intents.filter((intent) => intent.actor !== target.key);
        return true;
      },
    });
  }

  return orders;
}

function insideBoard(board: Board, p: Cell): boolean {
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return false;
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function validReturnCell(m: Match, unit: Unit, p: Cell): boolean {
  if (!insideBoard(m.board, p)) return false;
  const terrain = m.board.terrain(p);
  if (terrain !== "floor" && terrain !== "stage") return false;
  if (m.devices.some((device) => same(device, p))) return false;
  return !m.units.some((other) => other.key !== unit.key && alive(other) && same(other, p));
}

function returnCell(m: Match, unit: Unit): Cell | null {
  const origin: Cell = { x: unit.x, y: unit.y };
  const board = m.board;
  let best: Cell | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let y = board.top; y < board.top + board.height; y++) {
    for (let x = board.left; x < board.left + board.width; x++) {
      const cell = { x, y };
      if (!validReturnCell(m, unit, cell)) continue;
      const delta =
        Number.isFinite(origin.x) && Number.isFinite(origin.y)
          ? distance(origin, cell)
          : Number.POSITIVE_INFINITY;
      if (delta < bestDistance) {
        best = cell;
        bestDistance = delta;
      }
    }
  }
  return best;
}

/**
 * Se llama al iniciar cada ronda antes de `startRound`. Devuelve a los rivales
 * cuyo Ban temporal ya venció a la casilla válida más cercana a su posición
 * anterior (dentro del tablero, suelo o escenario, sin objetos ni otras
 * unidades vivas), conservando sus PV y su presencia en `m.units`. Mantiene
 * apartados a los bans aún vigentes, limpia banderas huérfanas o caducadas y
 * deja una ronda de inmunidad tras cada ban para impedir cadenas permanentes.
 * Es idempotente y no consume azar.
 */
export function restoreBans(m: Match): void {
  const round = currentRound(m);
  const keys = new Set(m.units.map((unit) => unit.key));

  for (const key of Object.keys(m.flags)) {
    if (key.startsWith(BAN_COOLDOWN_PREFIX)) {
      const unitKey = key.slice(BAN_COOLDOWN_PREFIX.length);
      const value = numericFlag(m, key);
      if (!keys.has(unitKey) || value === null || round >= value) delete m.flags[key];
    } else if (key.startsWith(BAN_PREFIX)) {
      const unitKey = key.slice(BAN_PREFIX.length);
      if (!keys.has(unitKey) || numericFlag(m, key) === null) delete m.flags[key];
    }
  }

  for (const unit of m.units) {
    const key = banFlag(unit.key);
    const raw = m.flags[key];
    if (typeof raw !== "number" || !Number.isFinite(raw)) continue;
    const until = Math.floor(raw);
    if (until > round) {
      m.order = m.order.filter((item) => item !== unit.key);
      continue;
    }
    delete m.flags[key];
    if (!alive(unit)) continue;
    const cell = returnCell(m, unit);
    if (cell) {
      unit.x = cell.x;
      unit.y = cell.y;
    }
  }
}
