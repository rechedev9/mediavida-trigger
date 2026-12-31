import { itemDef } from "../../data/items";
import type { ItemDef } from "../../data/types";
import type { Match, Order, Unit } from "./types";

// Consumibles ligeros: bebidas que curan PV o PM. Desbaneo (revivir) y las
// llaves quedan fuera de la acción adicional.
const LIGHT_CONSUMABLES = ["cafe", "cafe-doble", "cerveza"] as const;

function isLightConsumable(def: ItemDef | null): def is ItemDef {
  if (!def) return false;
  if (def.kind !== "hp" && def.kind !== "mp") return false;
  return Number.isFinite(def.amount) && def.amount > 0;
}

function stock(items: Record<string, number>, id: string): number {
  if (!items || typeof items !== "object" || !Object.hasOwn(items, id)) return 0;
  const count = items[id];
  if (typeof count !== "number" || !Number.isInteger(count) || count <= 0) return 0;
  return count;
}

function alive(u: Unit): boolean {
  return Number.isFinite(u.hp) && u.hp > 0;
}

function problem(m: Match, u: Unit, id: string, items: Record<string, number>): string | null {
  const def = itemDef(id);
  if (!isLightConsumable(def)) return "Ese objeto no es un consumible ligero.";
  if (stock(items, id) <= 0) return "Ya no quedan unidades de ese consumible.";
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (u.side !== "party") return "Solo el grupo puede usar consumibles.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede usar una acción adicional.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!u.bonus) return "Ya has usado tu acción adicional este turno.";
  return null;
}

function use(m: Match, u: Unit, id: string, items: Record<string, number>): boolean {
  if (problem(m, u, id, items) !== null) return false;
  const def = itemDef(id);
  const count = stock(items, id);
  if (!isLightConsumable(def) || count <= 0) return false;

  if (count === 1) delete items[id];
  else items[id] = count - 1;
  u.bonus = false;

  if (def.kind === "hp") {
    const cap = Number.isFinite(u.maxHp) ? u.maxHp : Number.POSITIVE_INFINITY;
    u.hp = Math.min(cap, u.hp + def.amount);
  } else if (def.kind === "mp") {
    const cap = Number.isFinite(u.maxMp) ? u.maxMp : Number.POSITIVE_INFINITY;
    u.mp = Math.min(cap, u.mp + def.amount);
  }
  return true;
}

/**
 * Órdenes para usar un consumible ligero del inventario como acción adicional
 * de `u` (café, café doble y cerveza; nunca desbaneo ni objetos clave). Cada
 * orden cura los PV o PM de quien la usa, respeta el máximo y descuenta una
 * unidad del inventario solo al confirmar. La vista previa no muta nada; al
 * aplicar se revalidan unidad activa, vida, cupo de acción adicional y
 * existencias, de modo que una orden caducada no cobra ni permite cadenas
 * gratuitas. Usar la adicional deja intacta la acción principal.
 */
export function consumables(m: Match, u: Unit, items: Record<string, number>): Order[] {
  const orders: Order[] = [];
  for (const id of LIGHT_CONSUMABLES) {
    const def = itemDef(id);
    const count = stock(items, id);
    if (!isLightConsumable(def) || count <= 0) continue;
    const reason = problem(m, u, id, items);
    const disabled = reason !== null;
    const cost = `${def.desc} Coste: acción adicional.`;
    orders.push({
      label: `Usar ${def.name} (adicional)`,
      hint: disabled ? `${reason} ${cost}` : `${cost} Quedan x${count}.`,
      ...(disabled ? { disabled: true } : {}),
      apply: () => use(m, u, id, items),
    });
  }
  return orders;
}
