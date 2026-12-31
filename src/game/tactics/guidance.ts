import { expectedHit } from "./enemies";
import { comboTechs } from "../../data/techs";
import { interrupted } from "./speaker";
import { risks } from "./opportunity";
import { displayName } from "./ribbon";
import { distance, type Cell, type Match, type Unit, type Order } from "./types";

/** Daño de las intenciones declaradas, antes de reacciones y de acciones futuras. */
export function exposure(m: Match, target: Unit) {
  let total = 0;
  for (const intent of m.intents) {
    const enemy = m.units.find((v) => v.key === intent.actor);
    if (enemy && enemy.hp > 0 && !interrupted(m, enemy.key))
      total += expectedHit(m, enemy, intent, target);
  }
  return total;
}

export function partyRisk(m: Match) {
  const hits = m.units
    .filter((v) => v.side === "party" && v.hp > 0)
    .map((v) => ({
      name: displayName(v),
      damage: exposure(m, v),
    }))
    .filter((hit) => hit.damage > 0);
  return hits.length ? hits.map((h) => `${h.name} -${h.damage}`).join("  ") : "Sin daño previsto";
}

export function reservationHint(m: Match, u: Unit) {
  for (const key of m.order.slice(1)) {
    const ally = m.units.find((v) => v.key === key && v.side === "party" && v.hp > 0);
    if (!ally) continue;
    const combo = comboTechs().find(
      (t) =>
        t.users.length === 2 &&
        t.users.includes(u.id) &&
        t.users.includes(ally.id) &&
        Math.min(u.mp, ally.mp) >= t.mp &&
        Math.min(u.level, ally.level) >= t.minLevel,
    );
    if (combo) return `${displayName(ally)}: ${combo.name} (${combo.mp} PM c/u)`;
  }
  return "Reserva para otro aliado esta ronda.";
}

export function attackPlan(m: Match, u: Unit, orders: Order[], routes: Cell[][]) {
  const destinations = new Map<Order, Cell>();
  const cells = routes
    .flatMap((route) => {
      const p = route.at(-1);
      if (!p) return [];
      return [{ p, danger: risks(m, u, route).length, damage: exposure(m, { ...u, ...p }) }];
    })
    .toSorted((a, b) => a.danger - b.danger || a.damage - b.damage);
  for (const order of orders) {
    if (!order.disabled || !order.from) continue;
    const best = cells.find((c) => order.from?.(c.p));
    if (best) destinations.set(order, best.p);
  }
  function rank(o: Order) {
    if (!o.disabled) return o.combo ? 0 : 1;
    return destinations.has(o) ? 2 : 3;
  }
  return {
    destinations,
    current: orders.filter((o) => !o.future).toSorted((a, b) => rank(a) - rank(b)),
    future: orders.filter((o) => o.future),
  };
}

export function deviceHint(m: Match, p: Cell) {
  const d = m.devices.find((v) => distance(v, p) <= 1);
  if (!d) return "";
  return {
    power: d.on ? "Cortar corriente" : "Dar corriente",
    server: "Servidor",
    speaker: "Altavoz",
    table: "Mesa",
    drink: "Bebida",
    fan: "Ventilador",
  }[d.kind];
}
