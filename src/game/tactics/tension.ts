import { ENEMIES } from "../../data/enemies";
import { spendAction } from "./budget";
import { record } from "./history";
import type { Match, Order, Unit } from "./types";

/** El padre marca así los encuentros opcionales (s3 de la LAN, nunca jefes). */
export const OPTIONAL_THREAD_FLAG = "optional-thread";
/** Tensión acumulada del hilo, entera y acotada entre 0 y `TENSION_LIMIT`. */
export const TENSION_FLAG = "optional-thread-tension";
/** Marca de cierre ya consumado: impide repetir el cierre o sus consecuencias. */
export const THREAD_CLOSED_FLAG = "optional-thread-closed";
/** Provocaciones necesarias para cerrar el hilo. */
export const TENSION_LIMIT = 3;

function enabled(m: Match): boolean {
  const flag = m.flags[OPTIONAL_THREAD_FLAG];
  if (typeof flag !== "number" || !Number.isFinite(flag) || flag <= 0) return false;
  return !m.units.some((unit) => unit.side === "enemy" && ENEMIES[unit.id]?.boss === true);
}

function tensionOf(m: Match): number {
  const raw = m.flags[TENSION_FLAG];
  if (typeof raw !== "number" || !Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(TENSION_LIMIT, Math.floor(raw)));
}

function markerClosed(m: Match): boolean {
  const marker = m.flags[THREAD_CLOSED_FLAG];
  return typeof marker === "number" && Number.isFinite(marker) && marker > 0;
}

function ready(m: Match, u: Unit): boolean {
  if (!enabled(m) || closed(m)) return false;
  if (!m.units.includes(u)) return false;
  if (u.side !== "party") return false;
  if (!(Number.isFinite(u.hp) && u.hp > 0)) return false;
  if (m.order[0] !== u.key) return false;
  if (!u.action) return false;
  return true;
}

/**
 * Indica si el hilo opcional ya se ha cerrado por alcanzar el límite de tensión.
 * No muta el encuentro. Un encuentro no opcional o con un jefe presente nunca
 * se considera cerrado por esta vía, para no saltar objetivos obligatorios.
 */
export function closed(m: Match): boolean {
  if (!enabled(m)) return false;
  return markerClosed(m) || tensionOf(m) >= TENSION_LIMIT;
}

/**
 * Órdenes de Foro para tensar el hilo de un encuentro opcional: `Provocar` sube
 * la tensión en 1 y `Ignorar` la baja en 1 (deshabilitada en 0). Ambas gastan
 * la acción principal al confirmar. Al llegar a `TENSION_LIMIT` el hilo se cierra
 * como acuerdo, con la consecuencia anunciada en la pista y en el historial; a
 * partir de ahí no se ofrecen más órdenes ni se repite el cierre. La vista previa
 * no muta el Match ni usa azar.
 */
export function tension(m: Match, u: Unit): Order[] {
  if (!ready(m, u)) return [];
  const level = tensionOf(m);
  const next = Math.min(TENSION_LIMIT, level + 1);
  const closes = next >= TENSION_LIMIT;
  const provokeHint = closes
    ? `La tensión llega a ${next}/${TENSION_LIMIT} y el hilo se cierra: el encuentro termina como acuerdo, sin botín adicional ni recompensas repetidas.`
    : `Sube la tensión del hilo de ${level} a ${next}/${TENSION_LIMIT}. Al llegar a ${TENSION_LIMIT} se cierra como acuerdo y el encuentro termina.`;
  const ignoreHint =
    level > 0
      ? `Baja la tensión del hilo de ${level} a ${level - 1}/${TENSION_LIMIT}. Evita el cierre.`
      : "La tensión ya está en 0: no hay nada que bajar.";

  return [
    {
      label: "Provocar",
      hint: provokeHint,
      apply: () => {
        if (!ready(m, u)) return false;
        if (!spendAction(u)) return false;
        const after = Math.min(TENSION_LIMIT, tensionOf(m) + 1);
        m.flags[TENSION_FLAG] = after;
        if (after >= TENSION_LIMIT) {
          m.flags[THREAD_CLOSED_FLAG] = 1;
          record(
            m,
            `La tensión del hilo llega a ${after}/${TENSION_LIMIT}: el hilo se cierra y el encuentro termina como acuerdo. Sin botín adicional ni recompensas repetidas.`,
          );
        } else {
          record(m, `La tensión del hilo sube a ${after}/${TENSION_LIMIT}.`);
        }
        return true;
      },
    },
    {
      label: "Ignorar",
      hint: ignoreHint,
      disabled: level <= 0,
      apply: () => {
        if (!ready(m, u)) return false;
        const current = tensionOf(m);
        if (current <= 0) return false;
        if (!spendAction(u)) return false;
        const after = current - 1;
        m.flags[TENSION_FLAG] = after;
        record(m, `La tensión del hilo baja a ${after}/${TENSION_LIMIT}.`);
        return true;
      },
    },
  ];
}
