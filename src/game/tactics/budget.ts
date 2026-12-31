import type { Match, Unit } from "./types";

/** Gasta pasos del presupuesto de movimiento; si no alcanza, no modifica la unidad. */
export function spendSteps(u: Unit, n: number): boolean {
  if (!Number.isInteger(n) || n < 0 || !Number.isFinite(u.steps) || n > u.steps) return false;
  u.steps -= n;
  return true;
}

/** Consume la acción principal una sola vez; el resto de cupos quedan intactos. */
export function spendAction(u: Unit): boolean {
  if (!u.action) return false;
  u.action = false;
  return true;
}

/** Termina el turno activo: quita la cabeza y los KO del orden, sin avanzar la ronda. */
export function finishTurn(m: Match): void {
  m.order.shift();
  const alive = new Set(m.units.filter((u) => u.hp > 0).map((u) => u.key));
  m.order = m.order.filter((key) => alive.has(key));
}
