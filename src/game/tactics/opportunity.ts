import { spendAction } from "./budget";
import { effect } from "./effect";
import { record } from "./history";
import { distance, type Cell, type Match, type Order, type Unit } from "./types";

const WITHDRAW_PREFIX = "withdraw:";

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

function withdrawKey(u: Unit): string {
  return `${WITHDRAW_PREFIX}${u.key}`;
}

function safeWithdraw(m: Match, u: Unit): boolean {
  return m.flags[withdrawKey(u)] === currentRound(m);
}

/** Enemigo vivo con reacción disponible distinto de la unidad que se mueve. */
function canReact(enemy: Unit, mover: Unit): boolean {
  return (
    enemy !== mover &&
    enemy.key !== mover.key &&
    enemy.side !== mover.side &&
    alive(enemy) &&
    enemy.reaction
  );
}

function inReach(enemy: Unit, cell: Cell): boolean {
  return distance(enemy, cell) <= 1;
}

type Opportunity = { enemy: Unit; step: number };

/**
 * Primera salida de alcance (distancia 1) de cada enemigo capaz de reaccionar
 * a lo largo de la ruta, en orden de paso y, dentro de cada paso, en el orden
 * estable de `m.units`. No muta la partida ni usa azar.
 */
function opportunities(m: Match, u: Unit, path: Cell[]): Opportunity[] {
  const out: Opportunity[] = [];
  if (!m.units.includes(u) || !alive(u)) return out;
  const seen = new Set<string>();
  let from: Cell = { x: u.x, y: u.y };
  for (const [step, to] of path.entries()) {
    for (const enemy of m.units) {
      if (seen.has(enemy.key) || !canReact(enemy, u)) continue;
      if (inReach(enemy, from) && !inReach(enemy, to)) {
        seen.add(enemy.key);
        out.push({ enemy, step });
      }
    }
    from = to;
  }
  return out;
}

/**
 * Unidades enemigas vivas con reacción que provocarían un ataque de
 * oportunidad al recorrer `path` desde la casilla actual de `u`: cada una
 * cuenta cuando la ruta cruza de estar a distancia 1 a salir de ella, aunque
 * cruce o rodee varias amenazas. Una retirada segura activa este turno deja la
 * previsión sin riesgos. No muta nada.
 */
export function risks(m: Match, u: Unit, path: Cell[]): Unit[] {
  if (safeWithdraw(m, u)) return [];
  return opportunities(m, u, path).map((opportunity) => opportunity.enemy);
}

/**
 * Confirma el desplazamiento de `u` por `path`: cada enemigo vivo con reacción
 * que deja de tener a `u` a distancia 1 le golpea una sola vez con el ataque
 * básico determinista (`effect`), gasta su reacción y no mueve a nadie. Se
 * detiene si `u` cae, no encadena más reacciones y no aplica nada durante una
 * retirada segura ni sobre una unidad que no es la activa.
 */
export function provoke(m: Match, u: Unit, path: Cell[]): void {
  if (!m.units.includes(u) || !alive(u)) return;
  if (m.order[0] !== u.key) return;
  if (safeWithdraw(m, u)) return;
  for (const { enemy } of opportunities(m, u, path)) {
    if (!alive(u)) break;
    if (!m.units.includes(enemy) || !alive(enemy) || !enemy.reaction) continue;
    const damage = effect(enemy, u, null);
    const hit = Number.isFinite(damage) && damage > 0 ? Math.round(damage) : 1;
    enemy.reaction = false;
    u.hp = Math.max(0, u.hp - hit);
    record(m, `${enemy.name} ataca por oportunidad a ${u.name} y causa ${hit} de daño.`);
    if (!alive(u)) {
      const living = new Set(m.units.filter(alive).map((unit) => unit.key));
      m.order = m.order.filter((key) => living.has(key));
    }
  }
}

function withdrawProblem(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede retirarse.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!u.action) return "No queda acción principal para retirarse.";
  return null;
}

/**
 * Orden de retirada segura para `u`: gasta la acción principal al confirmar y
 * marca el turno para que moverse no provoque ataques de oportunidad. La orden
 * queda deshabilitada sin acción, caída o fuera de turno y su `apply` vuelve a
 * validar todo antes de mutar.
 */
export function withdraw(m: Match, u: Unit): Order[] {
  const reason = withdrawProblem(m, u);
  return [
    {
      label: "Retirada segura",
      hint:
        reason ??
        "Gasta la acción principal: moverte este turno no provoca ataques de oportunidad.",
      disabled: reason !== null,
      focus: { x: u.x, y: u.y },
      apply: () => {
        if (withdrawProblem(m, u) !== null) return false;
        if (!spendAction(u)) return false;
        m.flags[withdrawKey(u)] = currentRound(m);
        record(
          m,
          `${u.name} se retira con seguridad: su movimiento no provoca ataques de oportunidad.`,
        );
        return true;
      },
    },
  ];
}
