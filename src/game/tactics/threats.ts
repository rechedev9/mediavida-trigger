import { cover } from "./cover";
import { visible } from "./sight";
import { same, type Intent, type Match, type Unit } from "./types";

function alive(u: Unit): boolean {
  return Number.isFinite(u.hp) && u.hp > 0;
}

function livingParty(u: Unit): boolean {
  return u.side === "party" && alive(u);
}

function actorOf(m: Match, i: Intent): Unit | null {
  const actor = m.units.find((u) => u.key === i.actor);
  return actor && alive(actor) ? actor : null;
}

function containsCell(cells: Intent["cells"], u: Unit): boolean {
  return cells.some((cell) => same(cell, u));
}

function baseDamage(i: Intent): number {
  return Number.isFinite(i.damage) && i.damage > 0 ? i.damage : 0;
}

/**
 * Unidades aliadas vivas que declara la intención, sin mutar la partida.
 *
 * - Golpe dirigido (`target` con clave): solo esa unidad si sigue viva; si ha
 *   caído devuelve una lista vacía y no busca otro blanco.
 * - Zona fijada al suelo (`target` null): aliados vivos que ocupan `cells` ahora
 *   mismo. Moverse fuera de la zona la evita; entrar en ella pasa a amenazar.
 *
 * La cobertura y la línea de visión se descuentan en `incoming`.
 */
export function threatened(m: Match, i: Intent): Unit[] {
  if (!actorOf(m, i)) return [];
  if (i.target !== null) {
    const target = m.units.find((u) => u.key === i.target && livingParty(u));
    return target ? [target] : [];
  }
  return m.units.filter((u) => livingParty(u) && containsCell(i.cells, u));
}

/**
 * Daño exacto que la intención haría a `u` en el estado actual, sin mutar nada.
 *
 * - Golpe dirigido: solo afecta al blanco indicado por `target`; si la línea de
 *   visión está bloqueada devuelve 0; si una mesa se interpone aplica la
 *   fracción de cobertura de `cover`. Moverse no basta para evitar un dirigido.
 * - Zona fija: daño íntegro de la intención si `u` sigue dentro de `cells`; la
 *   cobertura no reduce ataques de área.
 */
export function incoming(m: Match, i: Intent, u: Unit): number {
  if (!livingParty(u)) return 0;
  const actor = actorOf(m, i);
  if (!actor) return 0;
  const base = baseDamage(i);
  if (base <= 0) return 0;

  if (i.target !== null) {
    if (u.key !== i.target) return 0;
    if (!visible(m.board, actor, u)) return 0;
    const reduction = Math.min(1, Math.max(0, cover(m.board, actor, u)));
    return Math.max(0, Math.round(base * (1 - reduction)));
  }

  if (!containsCell(i.cells, u)) return 0;
  return base;
}
