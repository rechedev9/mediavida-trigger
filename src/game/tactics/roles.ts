import { spendAction } from "./budget";
import { record } from "./history";
import { distance, type Board, type Cell, type Match, type Order, type Unit } from "./types";

const USED_PREFIX = "role-used:";

const MP_GIFT = 2;
const STEP_GIFT = 2;
const STEP_CAP = 6;

const SPARK_RANGE = 3;
const CITATION_RANGE = 3;
const CHEST_RANGE = 2;
const COFFEE_RANGE = 3;
const SHORTCUT_RANGE = 3;
const ILLUSION_RANGE = 3;

type Blueprint = {
  title: string;
  missing: string;
  candidates(m: Match, u: Unit): Unit[];
  hint(u: Unit, target: Unit): string;
  effect(u: Unit, target: Unit): string;
};

function usedKey(key: string): string {
  return `${USED_PREFIX}${key}`;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function inside(board: Board, p: Cell): boolean {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
  return (
    p.x >= board.left &&
    p.x < board.left + board.width &&
    p.y >= board.top &&
    p.y < board.top + board.height
  );
}

function partyTargets(m: Match, u: Unit, range: number): Unit[] {
  return m.units.filter(
    (t) =>
      t !== u && t.side === "party" && alive(t) && inside(m.board, t) && distance(u, t) <= range,
  );
}

function enemyTargets(m: Match, u: Unit, range: number): Unit[] {
  return m.units.filter(
    (t) => t.side === "enemy" && alive(t) && inside(m.board, t) && distance(u, t) <= range,
  );
}

function byDistance(u: Unit): (a: Unit, b: Unit) => number {
  return (a, b) => distance(u, a) - distance(u, b);
}

function stepsOf(unit: Unit): number {
  return Number.isFinite(unit.steps) && unit.steps > 0 ? unit.steps : 0;
}

const BLUEPRINTS: ReadonlyMap<string, Blueprint> = new Map<string, Blueprint>([
  [
    "novato",
    {
      title: "Chispa prestada",
      missing: `No hay ningún aliado a ${SPARK_RANGE} casillas o menos al que le falten PM.`,
      candidates: (m, u) =>
        partyTargets(m, u, SPARK_RANGE)
          .filter(
            (t) =>
              Number.isFinite(t.mp) && Number.isFinite(t.maxMp) && t.maxMp > 0 && t.mp < t.maxMp,
          )
          .toSorted((a, b) => a.mp / a.maxMp - b.mp / b.maxMp),
      hint: (_u, t) =>
        `Presta ${MP_GIFT} PM a ${t.name} en (${t.x},${t.y}) sin superar su máximo. No hace daño.`,
      effect: (u, t) => {
        const before = Number.isFinite(t.mp) ? Math.max(0, t.mp) : 0;
        const after = Math.min(t.maxMp, before + MP_GIFT);
        t.mp = after;
        return `${u.name} comparte una chispa con ${t.name}: +${after - before} PM (${t.mp}/${t.maxMp}).`;
      },
    },
  ],
  [
    "stiles",
    {
      title: "Cita helada",
      missing: `No hay ningún enemigo a ${CITATION_RANGE} casillas o menos con reacción disponible.`,
      candidates: (m, u) =>
        enemyTargets(m, u, CITATION_RANGE)
          .filter((t) => t.reaction)
          .toSorted(byDistance(u)),
      hint: (_u, t) =>
        `Congela la reacción de ${t.name} en (${t.x},${t.y}) hasta la próxima ronda. No hace daño.`,
      effect: (u, t) => {
        t.reaction = false;
        return `${u.name} cita a ${t.name}: pierde su reacción hasta la próxima ronda.`;
      },
    },
  ],
  [
    "tute07011988",
    {
      title: "Hucha común",
      missing: `No hay ningún aliado a ${CHEST_RANGE} casillas o menos sin acción adicional.`,
      candidates: (m, u) =>
        partyTargets(m, u, CHEST_RANGE)
          .filter((t) => !t.bonus)
          .toSorted(byDistance(u)),
      hint: (_u, t) =>
        `Devuelve la acción adicional a ${t.name} en (${t.x},${t.y}) para volver a empujar o usar un objeto.`,
      effect: (u, t) => {
        t.bonus = true;
        return `${u.name} comparte la hucha con ${t.name}: recupera su acción adicional.`;
      },
    },
  ],
  [
    "don_verde",
    {
      title: "Café del FEDA",
      missing: `No hay ningún aliado a ${COFFEE_RANGE} casillas o menos sin reacción.`,
      candidates: (m, u) =>
        partyTargets(m, u, COFFEE_RANGE)
          .filter((t) => !t.reaction)
          .toSorted(byDistance(u)),
      hint: (_u, t) =>
        `Reactivar la reacción de ${t.name} en (${t.x},${t.y}) para responder una vez más esta ronda.`,
      effect: (u, t) => {
        t.reaction = true;
        return `${u.name} invita a café a ${t.name}: recupera su reacción.`;
      },
    },
  ],
  [
    "cryoned",
    {
      title: "Atajo de soldadura",
      missing: `No hay ningún aliado a ${SHORTCUT_RANGE} casillas o menos que pueda recibir más pasos.`,
      candidates: (m, u) =>
        partyTargets(m, u, SHORTCUT_RANGE)
          .filter((t) => stepsOf(t) < STEP_CAP)
          .toSorted((a, b) => stepsOf(a) - stepsOf(b) || distance(u, a) - distance(u, b)),
      hint: (_u, t) =>
        `Da ${STEP_GIFT} pasos extra a ${t.name} en (${t.x},${t.y}), hasta un máximo de ${STEP_CAP}, para moverse este turno.`,
      effect: (u, t) => {
        const before = stepsOf(t);
        t.steps = Math.min(STEP_CAP, before + STEP_GIFT);
        return `${u.name} abre un atajo a ${t.name}: +${t.steps - before} pasos (${t.steps}).`;
      },
    },
  ],
  [
    "mystee",
    {
      title: "Rotación LAN",
      missing: "No hay ningún aliado adyacente con quien intercambiar casilla.",
      candidates: (m, u) => partyTargets(m, u, 1).filter((t) => distance(u, t) === 1),
      hint: (u, t) =>
        `Intercambia tu casilla (${u.x},${u.y}) con ${t.name} en (${t.x},${t.y}); ambos cambian de posición.`,
      effect: (u, t) => {
        const from = { x: u.x, y: u.y };
        const to = { x: t.x, y: t.y };
        u.x = to.x;
        u.y = to.y;
        t.x = from.x;
        t.y = from.y;
        return `${u.name} rota posiciones con ${t.name}: ${u.name} pasa a (${u.x},${u.y}) y ${t.name} a (${t.x},${t.y}).`;
      },
    },
  ],
  [
    "xboss",
    {
      title: "Alucinación",
      missing: `No hay ningún enemigo a ${ILLUSION_RANGE} casillas o menos que todavía pueda moverse.`,
      candidates: (m, u) =>
        enemyTargets(m, u, ILLUSION_RANGE)
          .filter((t) => stepsOf(t) > 0)
          .toSorted(byDistance(u)),
      hint: (_u, t) =>
        `Deja a ${t.name} en (${t.x},${t.y}) sin pasos para moverse este turno. No hace daño.`,
      effect: (u, t) => {
        t.steps = 0;
        return `${u.name} alucina a ${t.name}: pierde sus pasos y no podrá moverse hasta la próxima ronda.`;
      },
    },
  ],
]);

function readiness(m: Match, u: Unit): string | null {
  if (!m.units.includes(u)) return "La unidad no participa en este encuentro.";
  if (u.side !== "party") return "Solo los compañeros del grupo tienen apoyo propio.";
  if (!alive(u)) return "La unidad está fuera de combate.";
  if (!inside(m.board, u)) return "La unidad está fuera del tablero.";
  if (m.order[0] !== u.key) return "Solo la unidad activa puede usar su apoyo.";
  if (!u.action) return "No queda acción disponible.";
  if (m.flags[usedKey(u.key)] === currentRound(m)) {
    return "El apoyo de esta ronda ya se ha usado.";
  }
  return null;
}

/**
 * Órdenes de apoyo propias de cada compañero según su `id`: Novato presta PM,
 * STILES hiela la reacción de un enemigo, tute07011988 devuelve una acción
 * adicional, Don_Verde devuelve una reacción, Cryoned da pasos, Mystee
 * intercambia casilla con un aliado adyacente y xBoSS deja sin pasos a un
 * enemigo. Cada una consume la acción principal, no hace daño y se limita a
 * una vez por ronda mediante una bandera numérica de esta ronda. La previsión
 * no muta el Match ni usa azar; `apply` revalida todo antes de confirmar.
 */
export function roles(m: Match, u: Unit): Order[] {
  if (u.side !== "party") return [];
  const blueprint = BLUEPRINTS.get(u.id);
  if (!blueprint) return [];

  const reason = readiness(m, u);
  if (reason !== null) {
    return [
      {
        label: blueprint.title,
        hint: reason,
        disabled: true,
        apply: () => false,
      },
    ];
  }

  const target = blueprint.candidates(m, u)[0];
  if (!target) {
    return [
      {
        label: blueprint.title,
        hint: blueprint.missing,
        disabled: true,
        apply: () => false,
      },
    ];
  }

  return [
    {
      label: `${blueprint.title}: ${target.name}`,
      hint: blueprint.hint(u, target),
      focus: { x: target.x, y: target.y },
      apply: () => {
        if (readiness(m, u) !== null) return false;
        if (!m.units.includes(target)) return false;
        if (!blueprint.candidates(m, u).includes(target)) return false;
        if (!spendAction(u)) return false;
        const line = blueprint.effect(u, target);
        m.flags[usedKey(u.key)] = currentRound(m);
        record(m, line);
        return true;
      },
    },
  ];
}
