import { effect } from "./effect";
import { inRange } from "./range";
import type { Match, Order, Unit } from "./types";

/** Alcance del golpe básico alternativo: solo cuerpo a cuerpo adyacente. */
const EDIT_RANGE = 1;

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function canEdit(m: Match, u: Unit): boolean {
  return (
    m.units.includes(u) && u.side === "party" && alive(u) && u.reaction && m.order[0] === u.key
  );
}

function canRedirect(m: Match, u: Unit, ally: Unit, target: Unit): boolean {
  if (!canEdit(m, u)) return false;
  if (!m.units.includes(ally) || !m.units.includes(target)) return false;
  if (ally.side !== "party" || !alive(ally) || !ally.reserved) return false;
  if (target.side !== "enemy" || !alive(target)) return false;
  return inRange(m.board, ally, target, EDIT_RANGE);
}

/**
 * Órdenes de reacción «Editar» para redirigir una reserva aliada hacia un
 * golpe alternativo contra un enemigo cercano. Cada orden corresponde a un
 * aliado vivo con `reserved` y un enemigo vivo dentro de alcance 1 con línea
 * de visión desde ese aliado; la vista previa calcula el daño determinista con
 * `effect` y no muta el encuentro. Al aplicar se revalidan actor activo,
 * reacción, reserva, vida, alcance y línea de visión; solo entonces se despunta
 * el daño al enemigo (sin deshacer daño previo), se gasta la reserva del aliado
 * y la reacción de `u`, y si el enemigo cae se retira del orden y se anulan
 * sus intenciones. Los objetos y PM no se tocan.
 */
export function edits(m: Match, u: Unit): Order[] {
  if (!canEdit(m, u)) return [];
  const orders: Order[] = [];
  const seen = new Set<string>();

  for (const ally of m.units) {
    if (ally.side !== "party" || !alive(ally) || !ally.reserved) continue;
    for (const target of m.units) {
      if (target.side !== "enemy" || !alive(target)) continue;
      if (!inRange(m.board, ally, target, EDIT_RANGE)) continue;
      const token = `${ally.key}:${target.key}`;
      if (seen.has(token)) continue;
      seen.add(token);

      const damage = effect(ally, target, null);
      orders.push({
        label: `Editar: ${ally.name} golpea a ${target.name}`,
        hint: `Redirige la reserva de ${ally.name}: ${damage} de daño a ${target.name}. Gasta la reserva y la reacción de ${u.name}.`,
        focus: { x: target.x, y: target.y },
        danger: [],
        apply: () => {
          if (!canRedirect(m, u, ally, target)) return false;
          const amount = effect(ally, target, null);
          target.hp = Math.max(0, target.hp - amount);
          ally.reserved = false;
          ally.action = false;
          u.reaction = false;
          if (target.hp <= 0) {
            m.order = m.order.filter((key) => key !== target.key);
            m.intents = m.intents.filter((intent) => intent.actor !== target.key);
          }
          return true;
        },
      });
    }
  }

  return orders;
}
