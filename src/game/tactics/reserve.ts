import type { TechDef } from "../../data/types";
import type { Match, Unit } from "./types";

/** Reserva la acción principal de una unidad hasta el turno de su compañero. */
export function reserve(m: Match, u: Unit): boolean {
  if (!m.units.includes(u)) return false;
  if (u.side !== "party" || u.hp <= 0 || !u.action || u.reserved) return false;
  u.action = false;
  u.reserved = true;
  return true;
}

/** Libera reservas de unidades caídas sin devolver acciones ni cobrar PM. */
export function releaseInvalid(m: Match): void {
  for (const u of m.units) {
    if (u.reserved && u.hp <= 0) u.reserved = false;
  }
}

/** Indica si el actor puede lanzar un combo con los demás participantes reservados. */
export function comboReady(m: Match, u: Unit, t: TechDef): boolean {
  if (t.users.length < 2 || !t.users.includes(u.id)) return false;
  if (u.side !== "party" || u.hp <= 0 || !u.action) return false;
  if (u.level < t.minLevel || u.mp < t.mp) return false;
  for (const id of t.users) {
    if (id === u.id) continue;
    const other = m.units.find((x) => x.id === id && x.side === "party");
    if (!other || !other.reserved || other.hp <= 0) return false;
    if (other.level < t.minLevel || other.mp < t.mp) return false;
  }
  return true;
}
