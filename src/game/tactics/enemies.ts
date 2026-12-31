import { ENEMIES } from "../../data/enemies";
import type { Element } from "../../data/types";
import { adapt } from "./behavior";
import { fireShield } from "./bond";
import { declareIntent } from "./intent";
import { lagvosIntent } from "./memory";
import { pursue } from "./pursuit";
import { obscured } from "./smoke";
import { incoming, threatened } from "./threats";
import { trollDamage, trollIntent } from "./troll";
import type { Intent, Match, Unit } from "./types";
import {
  VOTE_DEADLINE_ROUNDS,
  ballotFlag,
  openVote,
  pendingFlag,
  voteIntent,
  voteTally,
} from "./vote";

function isAlive(unit: Unit): boolean {
  return Number.isFinite(unit.hp) && unit.hp > 0;
}

function isBoss(unit: Unit): boolean {
  return ENEMIES[unit.id]?.boss === true;
}

/** Elemento del ataque que representa la intención, aunque lleve prefijo de conducta. */
function intentElement(actor: Unit, name: string): Element | null {
  const def = ENEMIES[actor.id];
  if (!def) return null;
  for (const attack of def.attacks) {
    if (name === attack.name || name.endsWith(`: ${attack.name}`)) return attack.element;
  }
  return null;
}

/** Reducción porcentual de guardia almacenada en `guard:<key>` (0..100). */
function guardPercent(m: Match, target: Unit): number {
  const raw = m.flags[`guard:${target.key}`];
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.min(100, raw);
}

function finalDamage(base: number, factor: number): number {
  if (!Number.isFinite(base) || base <= 0) return 0;
  if (!Number.isFinite(factor) || factor <= 0) return 0;
  return Math.max(1, Math.round(base * factor));
}

function currentRound(m: Match): number {
  return Number.isFinite(m.round) && m.round >= 1 ? Math.floor(m.round) : 1;
}

function hasPositiveFlag(m: Match, name: string): boolean {
  const value = m.flags[name];
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function clearBallots(m: Match, accusedKey: string): void {
  const prefix = `vote:ballot:${accusedKey}:`;
  for (const key of Object.keys(m.flags)) {
    if (key.startsWith(prefix)) delete m.flags[key];
  }
}

function duePendingVotes(m: Match): { key: string; accusedKey: string; deadline: number }[] {
  const prefix = pendingFlag("");
  const round = currentRound(m);
  const due: { key: string; accusedKey: string; deadline: number }[] = [];
  for (const key of Object.keys(m.flags).toSorted()) {
    if (!key.startsWith(prefix)) continue;
    const value = m.flags[key];
    if (typeof value !== "number" || !Number.isFinite(value) || value > round) continue;
    due.push({ key, accusedKey: key.slice(prefix.length), deadline: Math.floor(value) });
  }
  return due;
}

function sanctionBase(actor: Unit, target: Unit): number {
  const def = ENEMIES[actor.id];
  const attack =
    def?.attacks.find((candidate) => candidate.name === "Baneo temporal") ?? def?.attacks[0];
  if (!attack) return 0;
  const physical = attack.kind === "physical";
  const raw = physical
    ? actor.stats.fuerza * 2 + actor.level * 1.5
    : actor.stats.magia * 2.2 + actor.level * 1.5;
  const defense = physical ? target.stats.aguante : target.stats.defMagica;
  const mitigation = 60 / (60 + Math.max(0, defense) * 1.5);
  const base = raw * Math.max(0, attack.power) * mitigation;
  if (!Number.isFinite(base) || base <= 0) return 0;
  return Math.min(9999, Math.max(1, Math.round(base)));
}

function resolveDueVotes(m: Match, actor: Unit): void {
  for (const pending of duePendingVotes(m)) {
    delete m.flags[pending.key];
    const accused = m.units.find((unit) => unit.key === pending.accusedKey);
    if (!accused || !isAlive(accused)) continue;
    const tally = voteTally(m, actor, accused);
    if (!tally.passes) {
      m.log.push(`${actor.name}: la votación contra ${accused.name} no prospera.`);
      continue;
    }
    const base = sanctionBase(actor, accused);
    const factor = Math.max(0, 1 - guardPercent(m, accused) / 100);
    const damage = finalDamage(base, factor);
    if (damage <= 0) continue;
    accused.hp = Math.max(0, accused.hp - damage);
    m.log.push(`${actor.name}: sanción a ${accused.name} -${damage}.`);
  }
}

function banhammerIntent(m: Match, u: Unit): Intent {
  if (currentRound(m) % 2 === 0) return adapt(m, u, declareIntent(m, u));
  const declared = voteIntent(m, u);
  const accused = m.units.find((unit) => unit.key === declared.target);
  if (!accused || accused.side !== "party" || !isAlive(accused)) return declared;
  openVote(m, accused, VOTE_DEADLINE_ROUNDS);
  clearBallots(m, accused.key);
  if (!hasPositiveFlag(m, "vote-proof")) {
    const voter = m.units.find(
      (unit) => unit.key !== accused.key && unit.side === "party" && isAlive(unit),
    );
    if (voter) m.flags[ballotFlag(accused.key, voter.key)] = 1;
  }
  return voteIntent(m, u);
}

/**
 * Reemplaza `m.intents` por la declaración de todos los enemigos vivos al
 * empezar la ronda: los normales pasan por `declareIntent` y `adapt`, el Gran
 * Troll por `trollIntent`, Banhammer alterna votación con plazo y ataques
 * propios, y Lagvos por `lagvosIntent`. No muta unidades, orden ni usa azar.
 */
export function plan(m: Match): void {
  const intents: Intent[] = [];
  for (const unit of m.units) {
    if (unit.side !== "enemy" || !isAlive(unit)) continue;
    if (unit.id === "gran-troll") intents.push(trollIntent(m, unit));
    else if (unit.id === "banhammer") intents.push(banhammerIntent(m, unit));
    else if (unit.id === "lagvos") {
      // Repite el recuerdo cada tres rondas. Entre recuerdos alterna los ataques
      // propios del jefe, incluido Error 500 contra la protección de la Mansión.
      intents.push(m.round % 3 === 1 ? lagvosIntent(m, unit) : declareIntent(m, unit));
    } else intents.push(adapt(m, unit, declareIntent(m, unit)));
  }
  m.intents = intents;
}

/** Daño antes de reacciones, con la posición actual o la que señala el cursor. */
export function expectedHit(m: Match, actor: Unit, intent: Intent, target: Unit): number {
  if (intent.target !== null && obscured(m, actor, target)) return 0;
  const shield = intentElement(actor, intent.name) === "fuego" ? fireShield(m) : 0;
  const base = incoming(m, intent, target);
  const factor = (1 - shield) * (1 - guardPercent(m, target) / 100);
  return finalDamage(trollDamage(m, intent, target, base), factor);
}

/**
 * Resuelve la amenaza declarada por `u` y la retira de `m.intents` sin tocar
 * `m.order`. Aplica cobertura, línea de visión, zona, daño del Troll,
 * protección contra fuego y guardia porcentual; resume el resultado en
 * `m.log` y, tras atacar, hace que los enemigos no jefes persigan (`pursue`).
 */
export function enemyTurn(m: Match, u: Unit): void {
  const index = m.intents.findIndex((intent) => intent.actor === u.key);
  if (index < 0) {
    if (u.id === "banhammer" && isAlive(u)) resolveDueVotes(m, u);
    return;
  }
  const intent = m.intents[index];
  if (!intent) return;
  m.intents.splice(index, 1);

  const targets = threatened(m, intent);
  const details: string[] = [];
  let total = 0;

  for (const target of targets) {
    const damage = expectedHit(m, u, intent, target);
    if (damage > 0) {
      target.hp = Math.max(0, target.hp - damage);
      total += damage;
      details.push(`${target.name} -${damage}`);
    } else {
      details.push(`${target.name} sin daño`);
    }
  }

  const summary =
    details.length > 0
      ? `${u.name}: ${intent.name} > ${details.join(", ")} (total ${total}).`
      : `${u.name}: ${intent.name} sin objetivos.`;
  m.log.push(summary);

  if (u.id === "banhammer" && isAlive(u)) resolveDueVotes(m, u);
  if (!isBoss(u) && isAlive(u)) pursue(m, u);
}
