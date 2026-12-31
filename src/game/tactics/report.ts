import { spendAction } from "./budget";
import { record } from "./history";
import { threatened } from "./threats";
import { distance, type Intent, type Match, type Order, type Unit } from "./types";

const REPORT_PREFIX = "report:";
const IGNORE_PREFIX = "ignore:";

type Threat = {
  intent: Intent;
  actor: Unit;
  victims: Unit[];
  target: Unit | null;
  area: boolean;
};

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

/** Clave de bandera con la ronda en la que se marcó una amenaza con Reportar. */
export function reportKey(actorKey: string): string {
  return `${REPORT_PREFIX}${actorKey}`;
}

/** Clave de bandera con la ronda en la que se desvió una provocación con Ignorar. */
export function ignoreKey(actorKey: string): string {
  return `${IGNORE_PREFIX}${actorKey}`;
}

function activeMark(m: Match, key: string): boolean {
  const value = m.flags[key];
  return typeof value === "number" && Number.isFinite(value) && value === currentRound(m);
}

/** Indica si la amenaza de `actorKey` sigue marcada para interrumpirla esta ronda. */
export function isReported(m: Match, actorKey: string): boolean {
  return activeMark(m, reportKey(actorKey));
}

/** Indica si la provocación individual de `actorKey` ya se desvió esta ronda. */
export function isIgnored(m: Match, actorKey: string): boolean {
  return activeMark(m, ignoreKey(actorKey));
}

/** Intención vigente con daño positivo de un rival vivo que alcanza a algún aliado. */
function currentThreat(m: Match, intent: Intent): Threat | null {
  if (!m.intents.includes(intent)) return null;
  if (!Number.isFinite(intent.damage) || intent.damage <= 0) return null;
  const actor = m.units.find((unit) => unit.key === intent.actor);
  if (!actor || actor.side !== "enemy" || !alive(actor)) return null;
  const victims = threatened(m, intent);
  if (victims.length === 0) return null;
  const target =
    intent.target === null ? null : (victims.find((unit) => unit.key === intent.target) ?? null);
  return { intent, actor, victims, target, area: intent.target === null };
}

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (u.side !== "party") return "Solo el grupo puede responder.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede responder.";
  if (!u.action) return "No queda acción disponible.";
  return null;
}

function helpers(m: Match, u: Unit): Unit[] {
  return m.units.filter(
    (unit) => unit.key !== u.key && unit.side === "party" && alive(unit) && unit.reaction,
  );
}

function reportProblem(m: Match, u: Unit, intent: Intent): string | null {
  if (!currentThreat(m, intent)) return "La amenaza ya no está vigente.";
  const ready = readiness(m, u);
  if (ready) return ready;
  const threat = currentThreat(m, intent);
  if (!threat) return "La amenaza ya no está vigente.";
  if (isReported(m, threat.actor.key)) {
    return `Ya hay un reporte vigente contra ${threat.actor.name} esta ronda.`;
  }
  if (helpers(m, u).length === 0) {
    return "Necesitas otro aliado vivo con reacción para atender el reporte.";
  }
  return null;
}

/** Otro aliado vivo, el más cercano al rival que provoca, como nuevo blanco. */
function ignoreDestination(m: Match, u: Unit, actor: Unit): Unit | null {
  let best: Unit | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const unit of m.units) {
    if (unit.key === u.key || unit.side !== "party" || !alive(unit)) continue;
    const d = distance(actor, unit);
    if (d < bestDistance) {
      best = unit;
      bestDistance = d;
    }
  }
  return best;
}

function ignoreProblem(m: Match, u: Unit, intent: Intent): string | null {
  if (!currentThreat(m, intent)) return "La amenaza ya no está vigente.";
  const ready = readiness(m, u);
  if (ready) return ready;
  const threat = currentThreat(m, intent);
  if (!threat) return "La amenaza ya no está vigente.";
  if (threat.area) {
    return "Ignorar no desvía ataques de área: la zona sigue afectando a todos.";
  }
  if (intent.target !== u.key) {
    const name = threat.target?.name ?? "otro aliado";
    return `Solo quien recibe la provocación puede ignorarla: sigue apuntando a ${name}.`;
  }
  if (isIgnored(m, threat.actor.key)) {
    return `La provocación de ${threat.actor.name} ya fue desviada esta ronda.`;
  }
  if (!ignoreDestination(m, u, threat.actor)) {
    return "No hay otro aliado vivo a quien desviar la provocación.";
  }
  return null;
}

function victimNames(threat: Threat): string {
  return threat.victims.map((unit) => unit.name).join(", ");
}

function reportHint(m: Match, u: Unit, threat: Threat): string {
  const base = threat.area
    ? `${threat.actor.name} anuncia ${threat.intent.name} sobre una zona (${threat.intent.damage} de daño; afecta a ${victimNames(threat)}).`
    : `${threat.actor.name} anuncia ${threat.intent.name} contra ${victimNames(threat)} (${threat.intent.damage} de daño).`;
  const problem = reportProblem(m, u, threat.intent);
  if (problem) return `${base} ${problem}`;
  const who = helpers(m, u)
    .map((unit) => unit.name)
    .join(", ");
  return `${base} Gasta tu acción y lo marca esta ronda: un aliado con reacción (${who}) podrá interrumpirlo. El reporte no cancela el ataque por sí solo.`;
}

function ignoreHint(m: Match, u: Unit, threat: Threat): string {
  const problem = ignoreProblem(m, u, threat.intent);
  if (problem) return problem;
  const destination = ignoreDestination(m, u, threat.actor);
  if (!destination) return "No hay otro aliado vivo a quien desviar la provocación.";
  const from = threat.target?.name ?? "el blanco actual";
  return `Desvía ${threat.intent.name} de ${threat.actor.name} de ${from} hacia ${destination.name} (${destination.x},${destination.y}). Gasta tu acción y expone a ${destination.name} como nuevo blanco esta ronda: el golpe no se anula.`;
}

function applyReport(m: Match, u: Unit, intent: Intent): boolean {
  if (reportProblem(m, u, intent) !== null) return false;
  const threat = currentThreat(m, intent);
  if (!threat) return false;
  if (!spendAction(u)) return false;
  m.flags[reportKey(threat.actor.key)] = currentRound(m);
  m.flags[`reporter:${threat.actor.key}`] = m.units.indexOf(u);
  record(
    m,
    `${u.name} reporta ${threat.intent.name} de ${threat.actor.name}: marcado esta ronda para interrumpirlo con ayuda.`,
  );
  return true;
}

function applyIgnore(m: Match, u: Unit, intent: Intent): boolean {
  if (ignoreProblem(m, u, intent) !== null) return false;
  const threat = currentThreat(m, intent);
  if (!threat) return false;
  const destination = ignoreDestination(m, u, threat.actor);
  if (!destination) return false;
  const from = threat.target?.name ?? "el blanco actual";
  if (!spendAction(u)) return false;
  intent.target = destination.key;
  intent.cells = [{ x: destination.x, y: destination.y }];
  m.flags[ignoreKey(threat.actor.key)] = currentRound(m);
  record(
    m,
    `${u.name} ignora la provocación de ${threat.actor.name}: ${threat.intent.name} se desvía de ${from} hacia ${destination.name} y gasta su acción.`,
  );
  return true;
}

/**
 * Respuestas distintas ante las intenciones vigentes de `m.intents`:
 * - Reportar marca una amenaza (dirigida o de área) para esta ronda y gasta la
 *   acción; exige otro aliado vivo con reacción que pueda interrumpirla. No
 *   cancela la intención por sí mismo.
 * - Ignorar solo desvía una provocación individual dirigida a `u` hacia otro
 *   aliado vivo (el más cercano al rival), gastando la acción y exponiéndolo
 *   como nuevo blanco visible en `danger`. Nunca toca ataques de área, no
 *   anula el golpe y no se puede encadenar sobre el mismo rival en la ronda.
 *
 * Previsualizar no muta `m` ni `u`; solo `apply()` al confirmar modifica la
 * partida. Sin azar.
 */
export function reports(m: Match, u: Unit): Order[] {
  const orders: Order[] = [];
  for (const intent of m.intents) {
    const threat = currentThreat(m, intent);
    if (!threat) continue;
    const focus = { x: threat.actor.x, y: threat.actor.y };
    const reportIssue = reportProblem(m, u, intent);
    orders.push({
      label: `Reportar: ${threat.intent.name}`,
      hint: reportHint(m, u, threat),
      ...(reportIssue ? { disabled: true } : {}),
      focus,
      danger: threat.intent.cells.map((cell) => ({ x: cell.x, y: cell.y })),
      apply: () => applyReport(m, u, intent),
    });

    const ignoreIssue = ignoreProblem(m, u, intent);
    const destination = ignoreIssue === null ? ignoreDestination(m, u, threat.actor) : null;
    orders.push({
      label: `Ignorar: ${threat.intent.name}`,
      hint: ignoreHint(m, u, threat),
      ...(ignoreIssue ? { disabled: true } : {}),
      focus: { x: focus.x, y: focus.y },
      danger: destination ? [{ x: destination.x, y: destination.y }] : [],
      apply: () => applyIgnore(m, u, intent),
    });
  }
  return orders;
}
