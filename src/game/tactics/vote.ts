import { distance, type Intent, type Match, type Unit } from "./types";

/** Rondas completas que hay para impugnar una votación recién abierta. */
export const VOTE_DEADLINE_ROUNDS = 1;

/** Prefijo estable para reconocer las intenciones de votación entre las de ataque. */
const VOTE_NAME_PREFIX = "Votos";

/** Clave numérica de la sanción pendiente de un acusado; el valor es la ronda límite. */
export function pendingFlag(accusedKey: string): string {
  return `vote:pending:${accusedKey}`;
}

/**
 * Clave numérica del voto de una unidad sobre un acusado: 1 a favor, -1 en contra
 * y 0 abstención. Si no existe, la unidad vota según su bando.
 */
export function ballotFlag(accusedKey: string, voterKey: string): string {
  return `vote:ballot:${accusedKey}:${voterKey}`;
}

type Ballot = "for" | "against" | "abstain";

type VoteCount = {
  voter: Unit;
  ballot: Ballot;
};

export type VoteTally = {
  actorKey: string;
  accusedKey: string;
  deadline: number;
  counted: VoteCount[];
  excluded: Unit[];
  favor: number;
  against: number;
  abstentions: number;
  passes: boolean;
};

function alive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

function uniqueUnits(m: Match): Unit[] {
  const seen = new Set<string>();
  const units: Unit[] = [];
  for (const unit of m.units) {
    if (seen.has(unit.key)) continue;
    seen.add(unit.key);
    units.push(unit);
  }
  return units;
}

function activeDeadline(m: Match, accusedKey: string): number | null {
  const raw = m.flags[pendingFlag(accusedKey)];
  const now = currentRound(m);
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw < now) return null;
  return Math.floor(raw);
}

function defaultDeadline(m: Match): number {
  return currentRound(m) + VOTE_DEADLINE_ROUNDS;
}

/**
 * Marca una sanción pendiente para `accused` y devuelve la ronda límite. Si ya
 * había una votación vigente para esa unidad conserva su plazo sin reiniciarlo.
 */
export function openVote(m: Match, accused: Unit, rounds = VOTE_DEADLINE_ROUNDS): number {
  const active = activeDeadline(m, accused.key);
  if (active !== null) return active;
  const span =
    Number.isFinite(rounds) && rounds >= 1 ? Math.max(1, Math.floor(rounds)) : VOTE_DEADLINE_ROUNDS;
  const deadline = currentRound(m) + span;
  m.flags[pendingFlag(accused.key)] = deadline;
  return deadline;
}

/** Indica si una intención almacenada en `m.intents` es la votación visible. */
export function isVoteIntent(intent: Intent): boolean {
  return intent.name === VOTE_NAME_PREFIX || intent.name.startsWith(`${VOTE_NAME_PREFIX} `);
}

function unitByKey(m: Match, key: string): Unit | null {
  return uniqueUnits(m).find((unit) => unit.key === key) ?? null;
}

function flaggedAccused(m: Match): Unit | null {
  for (const unit of uniqueUnits(m)) {
    if (activeDeadline(m, unit.key) !== null) return unit;
  }
  return null;
}

function nearestAccused(m: Match, actor: Unit): Unit {
  const units = uniqueUnits(m);
  const others = units.filter((unit) => unit.key !== actor.key);
  const livingOpponents = others.filter((unit) => alive(unit) && unit.side !== actor.side);
  const livingOthers = others.filter(alive);
  const pool =
    livingOpponents.length > 0
      ? livingOpponents
      : livingOthers.length > 0
        ? livingOthers
        : others.length > 0
          ? others
          : [actor];

  let best = pool[0] ?? actor;
  let bestDistance = distance(actor, best);
  for (const unit of pool.slice(1)) {
    const d = distance(actor, unit);
    if (d < bestDistance) {
      best = unit;
      bestDistance = d;
    }
  }
  return best;
}

function accusedFor(m: Match, actor: Unit): Unit {
  const pending = flaggedAccused(m);
  if (pending) return pending;
  const ownVote = m.intents.find((intent) => isVoteIntent(intent) && intent.actor === actor.key);
  const storedVote =
    (ownVote?.target ? unitByKey(m, ownVote.target) : null) ??
    m.intents
      .filter(isVoteIntent)
      .map((intent) => (intent.target ? unitByKey(m, intent.target) : null))
      .find((unit): unit is Unit => unit !== null);
  return storedVote ?? nearestAccused(m, actor);
}

function ballotOf(m: Match, actor: Unit, accused: Unit, voter: Unit): Ballot {
  const raw = m.flags[ballotFlag(accused.key, voter.key)];
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw > 0) return "for";
    if (raw < 0) return "against";
    return "abstain";
  }
  return voter.side === actor.side ? "for" : "against";
}

/**
 * Recuento determinista de la votación sobre `accused`: no vota el propio
 * acusado; las unidades fuera de combate (`hp <= 0`) no cuentan y se listan
 * aparte, pero la votación se resuelve igualmente con el resto. El empate
 * rechaza la sanción. No muta `m` ni consulta azar.
 */
export function voteTally(m: Match, actor: Unit, accused: Unit): VoteTally {
  const counted: VoteCount[] = [];
  const excluded: Unit[] = [];
  for (const voter of uniqueUnits(m)) {
    if (voter.key === accused.key) continue;
    if (!alive(voter)) {
      excluded.push(voter);
      continue;
    }
    counted.push({ voter, ballot: ballotOf(m, actor, accused, voter) });
  }

  const favor = counted.filter((entry) => entry.ballot === "for").length;
  const against = counted.filter((entry) => entry.ballot === "against").length;
  const abstentions = counted.filter((entry) => entry.ballot === "abstain").length;
  const active = activeDeadline(m, accused.key);
  return {
    actorKey: actor.key,
    accusedKey: accused.key,
    deadline: active ?? defaultDeadline(m),
    counted,
    excluded,
    favor,
    against,
    abstentions,
    passes: favor > against && favor > 0,
  };
}

function ballotText(ballot: Ballot): string {
  if (ballot === "for") return "a favor";
  if (ballot === "against") return "en contra";
  return "se abstiene";
}

function intentName(accused: Unit, tally: VoteTally): string {
  const base = `Votos ${tally.favor}-${tally.against} contra ${accused.name}, plazo ronda ${tally.deadline}`;
  const counted =
    tally.counted.length > 0
      ? tally.counted.map((entry) => `${entry.voter.name} ${ballotText(entry.ballot)}`).join(", ")
      : "sin votos válidos";
  const excluded =
    tally.excluded.length > 0
      ? ` · fuera de combate: ${tally.excluded.map((unit) => unit.name).join(", ")}`
      : "";
  return `${base} · votan: ${counted}${excluded}`;
}

/**
 * Declaración visible y pura de la votación de Banhammer: el acusado es el
 * objetivo dirigido (`target`), la casilla resaltada es la suya y el nombre
 * muestra los votos que cuentan y la ronda límite para impugnar. Si ya hay una
 * votación pendiente o declarada en `m.intents`, conserva su acusado y plazo.
 */
export function voteIntent(m: Match, u: Unit): Intent {
  const accused = accusedFor(m, u);
  const tally = voteTally(m, u, accused);
  return {
    actor: u.key,
    name: intentName(accused, tally),
    target: accused.key,
    cells: [{ x: accused.x, y: accused.y }],
    damage: 0,
  };
}

function hasPendingSanction(m: Match): boolean {
  if (m.intents.some(isVoteIntent)) return true;
  return Object.keys(m.flags).some(
    (key) =>
      key.startsWith("vote:pending:") &&
      typeof m.flags[key] === "number" &&
      Number.isFinite(m.flags[key]) &&
      (m.flags[key] ?? 0) >= currentRound(m),
  );
}

/**
 * Unidad viva con acción principal: gasta solo `action` para anular la sanción
 * pendiente (retira las intenciones de voto y borra sus marcas de plazo). Si no
 * hay votación pendiente o la unidad no puede actuar devuelve `false` sin mutar
 * nada; `bonus`, `reaction` y `steps` quedan intactos.
 */
export function contest(m: Match, u: Unit): boolean {
  if (!m.units.includes(u) || !alive(u) || !u.action) return false;
  if (!hasPendingSanction(m)) return false;

  u.action = false;
  m.intents = m.intents.filter((intent) => !isVoteIntent(intent));
  for (const key of Object.keys(m.flags)) {
    if (key.startsWith("vote:pending:")) delete m.flags[key];
  }
  return true;
}
