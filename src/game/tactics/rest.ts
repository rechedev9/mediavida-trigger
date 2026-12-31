import { spendAction } from "./budget";
import { record } from "./history";
import type { Match, Order, Unit } from "./types";

/** Fracción de los PM máximos que recupera Descansar en cada uso. */
export const REST_FRACTION = 0.25;

/** PM mínimos que recupera Descansar para que cualquier miembro gane una técnica básica. */
export const REST_MIN_MP = 2;

function alive(u: Unit): boolean {
  return Number.isFinite(u.hp) && u.hp > 0;
}

/**
 * PM que recupera un descanso de `u`: un cuarto de sus PM máximos, redondeado
 * hacia arriba y como mínimo 2. Devuelve 0 si la unidad no tiene PM máximos
 * válidos. No tiene en cuenta los PM que falten ni muta la unidad.
 */
export function restGain(u: Unit): number {
  if (!Number.isFinite(u.maxMp) || u.maxMp <= 0) return 0;
  return Math.max(REST_MIN_MP, Math.ceil(Math.floor(u.maxMp) * REST_FRACTION));
}

function reason(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (u.side !== "party") return "Solo el grupo puede descansar.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede descansar.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!u.action) return "No queda acción disponible.";
  if (!Number.isFinite(u.mp) || !Number.isFinite(u.maxMp) || u.maxMp <= 0) {
    return "La unidad no tiene PM que recuperar.";
  }
  if (u.mp >= u.maxMp) return "Los PM ya están al máximo.";
  return null;
}

/**
 * Órdenes para recuperar PM a cambio de la acción principal: un único
 * «Descansar» que no gasta karma, consumibles ni pasos. La vista previa no muta
 * el encuentro; al aplicar se revalida todo, se gasta la acción y solo entonces
 * se suman los PM (sin pasar del máximo). Queda deshabilitada, con el motivo en
 * `hint`, si la unidad no es la activa del grupo, está caída, no tiene acción o
 * ya tiene los PM llenos; en ese caso `apply` devuelve `false` sin tocar nada.
 */
export function rest(m: Match, u: Unit): Order[] {
  const problem = reason(m, u);
  const missing =
    Number.isFinite(u.mp) && Number.isFinite(u.maxMp) ? Math.max(0, u.maxMp - u.mp) : 0;
  const restored = Math.min(restGain(u), missing);
  return [
    {
      label: "Descansar",
      hint: problem ?? `Recupera ${restored} PM a cambio de la acción, sin karma ni consumibles.`,
      ...(problem ? { disabled: true } : {}),
      focus: { x: u.x, y: u.y },
      apply: () => {
        if (reason(m, u) !== null) return false;
        const amount = Math.min(restGain(u), Math.max(0, u.maxMp - u.mp));
        if (!Number.isFinite(amount) || amount <= 0) return false;
        if (!spendAction(u)) return false;
        u.mp += amount;
        record(m, `${u.name} descansa: recupera ${amount} PM.`);
        return true;
      },
    },
  ];
}
