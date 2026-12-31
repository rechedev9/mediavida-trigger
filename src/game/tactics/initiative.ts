import type { Match, Unit } from "./types";

/** Presupuesto inicial de movimiento por turno (T5). */
export const ROUND_STEPS = 4;

function sideRank(unit: Unit): number {
  return unit.side === "party" ? 0 : 1;
}

/**
 * Inicia una nueva ronda: rellena `order` con las unidades vivas ordenadas por
 * velocidad descendente y reparte los presupuestos de movimiento, acción,
 * acción adicional y reacción. Los empates entre bandos ponen primero a los
 * aliados; el resto de empates conserva el orden original de `m.units`.
 * No modifica `m.round` ni el estado `reserved`.
 */
export function startRound(m: Match): void {
  const seen = new Set<string>();
  const alive = m.units.filter((unit) => {
    if (unit.hp <= 0 || seen.has(unit.key)) return false;
    seen.add(unit.key);
    return true;
  });

  for (const unit of alive) {
    unit.steps = ROUND_STEPS;
    unit.action = true;
    unit.bonus = true;
    unit.reaction = true;
  }

  m.order = alive
    .map((unit, index) => ({ unit, index }))
    .toSorted(
      (a, b) =>
        b.unit.stats.velocidad - a.unit.stats.velocidad ||
        sideRank(a.unit) - sideRank(b.unit) ||
        a.index - b.index,
    )
    .map(({ unit }) => unit.key);
}
