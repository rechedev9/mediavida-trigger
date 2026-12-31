import { slide } from "./ice";
import {
  same,
  type Board,
  type Cell,
  type Device,
  type Match,
  type Order,
  type Unit,
} from "./types";

const DEVICE_NAMES: Readonly<Record<Device["kind"], string>> = {
  power: "la regleta",
  server: "el servidor",
  fan: "el ventilador",
  speaker: "el altavoz",
  drink: "la bebida",
  table: "la mesa",
};

type PushPlan = {
  first: Cell;
  destination: Cell;
  reason: string | null;
};

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function inside(board: Board, p: Cell): boolean {
  if (!Number.isInteger(p.x) || !Number.isInteger(p.y)) return false;
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

/** Un paso ortogonal desde el actor hacia el blanco; null si no son adyacentes. */
function direction(m: Match, u: Unit, target: Unit): Cell | null {
  if (!Number.isInteger(u.x) || !Number.isInteger(u.y)) return null;
  if (!Number.isInteger(target.x) || !Number.isInteger(target.y)) return null;
  const dx = target.x - u.x;
  const dy = target.y - u.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
  return { x: dx, y: dy };
}

function obstacleReason(m: Match, target: Unit, destination: Cell): string | null {
  if (!inside(m.board, destination)) return "Una pared detiene el empujón.";
  const terrain = m.board.terrain(destination);
  if (terrain === "wall") return "Una pared detiene el empujón.";
  if (terrain === "table") return "Una mesa detiene el empujón.";
  if (terrain !== "floor" && terrain !== "stage") return "El terreno detiene el empujón.";

  const blocker = m.units.find(
    (unit) => unit !== target && unit.key !== target.key && alive(unit) && same(unit, destination),
  );
  if (blocker) return `Choca con ${blocker.name}: no puede ocupar su casilla.`;

  const device = m.devices.find((item) => same(item, destination));
  if (device) return `Choca con ${DEVICE_NAMES[device.kind]}: el empujón se detiene.`;

  return null;
}

function plan(m: Match, u: Unit, target: Unit): PushPlan | null {
  if (!m.units.includes(u) || !m.units.includes(target)) return null;
  if (u === target || u.key === target.key) return null;
  if (!alive(u) || !alive(target)) return null;
  const step = direction(m, u, target);
  if (!step) return null;
  const first = { x: target.x + step.x, y: target.y + step.y };
  const reason = obstacleReason(m, target, first);
  if (reason !== null) return { first, destination: first, reason };
  return { first, destination: slide(m, target, first), reason: null };
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (m.order[0] !== u.key) return "No es el turno de esta unidad.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!u.bonus) return "No queda acción adicional.";
  return null;
}

function dangerousCell(m: Match, cell: Cell): boolean {
  for (const intent of m.intents) {
    if (intent.target !== null) continue;
    if (!intent.cells.some((area) => same(area, cell))) continue;
    const actor = m.units.find((unit) => unit.key === intent.actor);
    if (actor && actor.side === "enemy" && alive(actor)) return true;
  }
  return false;
}

/**
 * Casilla prevista donde queda `target` tras un empujón de `u`, o `null` si no
 * se puede empujar: deben estar ambos vivos en el encuentro, ser adyacentes en
 * ortogonal y la casilla siguiente debe estar dentro del tablero, sin muro,
 * mesa, objeto ni otra unidad viva. Si la casilla pisada es hielo, aplica
 * `slide` para devolver la casilla final de parada. No muta el Match ni
 * consulta azar; no comprueba el cupo de acción adicional.
 */
export function pushEnd(m: Match, u: Unit, target: Unit): Cell | null {
  const result = plan(m, u, target);
  if (!result || result.reason !== null) return null;
  return { x: result.destination.x, y: result.destination.y };
}

/**
 * Órdenes para empujar una casilla a cada unidad viva adyacente en ortogonal,
 * gastando la acción adicional al confirmar. Si el actor no está activo, caído
 * o sin acción adicional devuelve una lista vacía. Los choques con paredes,
 * bordes, mesas, objetos u otras unidades se muestran deshabilitados con el
 * motivo en `hint`; `focus` y `danger` señalan la casilla final prevista,
 * incluido el deslizamiento por hielo, y `danger` solo la marca cuando cae en
 * una zona fija de una intención enemiga. `apply` revalida todo, exige que el
 * destino calculado siga siendo exactamente el previsto y solo entonces mueve
 * al blanco y consume el cupo; si falla o se cancela, no muta nada.
 */
export function pushes(m: Match, u: Unit): Order[] {
  if (readiness(m, u) !== null) return [];
  const orders: Order[] = [];

  for (const target of m.units) {
    if (target === u || target.key === u.key) continue;
    if (!alive(target)) continue;
    const result = plan(m, u, target);
    if (!result) continue;

    const { first, destination, reason } = result;
    const expected = { x: destination.x, y: destination.y };
    const disabled = reason !== null;
    const danger = !disabled && dangerousCell(m, destination);
    const focus = inside(m.board, destination) ? destination : target;
    const position = `(${destination.x},${destination.y})`;
    const slid = !disabled && !same(first, destination);
    const moveHint = slid
      ? `Gasta la acción adicional y empuja a ${target.name} a (${first.x},${first.y}); el hielo lo desliza hasta ${position}.`
      : `Gasta la acción adicional y desplaza a ${target.name} a ${position}.`;
    const hint = disabled ? reason : danger ? `${moveHint} Termina en zona peligrosa.` : moveHint;

    orders.push({
      label: `Empujar a ${target.name}`,
      hint,
      ...(disabled ? { disabled: true } : {}),
      focus: { x: focus.x, y: focus.y },
      danger: danger ? [{ x: destination.x, y: destination.y }] : [],
      apply: () => {
        if (readiness(m, u) !== null) return false;
        if (!m.units.includes(target) || !alive(target)) return false;
        const fresh = plan(m, u, target);
        if (!fresh || fresh.reason !== null) return false;
        if (!same(fresh.destination, expected)) return false;
        const dest = fresh.destination;
        u.bonus = false;
        target.x = dest.x;
        target.y = dest.y;
        return true;
      },
    });
  }

  return orders;
}
