import { techDef } from "../../data/techs";
import { spendAction } from "./budget";
import type { Match, Order, Unit } from "./types";

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function canUseBump(u: Unit): boolean {
  if (u.id === "novato" || u.key === "novato") return true;
  const def = techDef("bump");
  return def !== null && def.users.includes(u.id);
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (u.side !== "party") return "Solo el grupo puede usar Bump.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede usar Bump.";
  if (!u.action) return "No queda acción disponible.";
  return null;
}

function eligible(m: Match, u: Unit, target: Unit): boolean {
  if (!m.units.includes(target) || target.key === u.key) return false;
  if (target.side !== u.side || !alive(target)) return false;
  const index = m.order.indexOf(target.key);
  if (index <= 1) return false;
  // Una reserva ya gastó su acción, pero puede conservarla al cambiar de puesto.
  return target.reserved || target.action;
}

function bumpedOrder(order: string[], actorKey: string, targetKey: string): string[] {
  const rest = order.slice(1).filter((key) => key !== actorKey && key !== targetKey);
  return [actorKey, targetKey, ...rest];
}

function orderText(m: Match, keys: string[]): string {
  const byKey = new Map<string, Unit>();
  for (const unit of m.units) if (!byKey.has(unit.key)) byKey.set(unit.key, unit);
  return keys.map((key) => byKey.get(key)?.name ?? key).join(" > ");
}

/**
 * Órdenes de Bump para adelantar a un compañero que aún no ha actuado.
 * Cada orden muestra en su pista el orden resultante y solo al aplicarse
 * mueve al objetivo justo detrás del actor activo, que permanece en la cabeza.
 * No duplica turnos ni recupera acciones ya gastadas: la reserva de combo del
 * objetivo se conserva intacta. La vista previa no muta `m` ni `u`.
 */
export function bumps(m: Match, u: Unit): Order[] {
  if (!canUseBump(u)) return [];
  const reason = readiness(m, u);
  const orders: Order[] = [];
  const seen = new Set<string>();
  for (let index = 1; index < m.order.length; index++) {
    const key = m.order[index];
    if (!key || key === u.key || seen.has(key)) continue;
    seen.add(key);
    const target = m.units.find((unit) => unit.key === key);
    if (!target) continue;
    if (index === 1) continue;
    if (!target.reserved && !target.action) continue;
    if (target.side !== u.side || !alive(target)) continue;
    if (!eligible(m, u, target)) continue;

    const nextOrder = bumpedOrder(m.order, u.key, target.key);
    const preview = orderText(m, nextOrder);
    const reserveNote = target.reserved
      ? " Conserva su reserva de combo y la acción ya gastada."
      : "";
    const hint = reason
      ? `${reason} Orden resultante: ${preview}.`
      : `Orden resultante: ${preview}. Gasta la acción principal.${reserveNote}`;
    orders.push({
      label: `Adelantar a ${target.name}`,
      hint,
      ...(reason ? { disabled: true } : {}),
      focus: { x: target.x, y: target.y },
      apply: () => {
        if (readiness(m, u) !== null) return false;
        if (!eligible(m, u, target)) return false;
        if (!spendAction(u)) return false;
        m.order = bumpedOrder(m.order, u.key, target.key);
        m.flags.bumped = m.round;
        return true;
      },
    });
  }
  return orders;
}
