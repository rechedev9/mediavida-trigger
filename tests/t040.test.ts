import { expect, test } from "bun:test";
import { ENEMIES, enemyDef } from "../src/data/enemies";
import { mapDef } from "../src/data/maps";
import { memberDef } from "../src/data/party";
import type { EnemyAttack } from "../src/data/types";
import { maxHp, maxMp, strike, type Rng } from "../src/game/combat";
import type { GameState, MemberState } from "../src/game/state";
import { makeBoard } from "../src/game/tactics/board";
import { adapt } from "../src/game/tactics/behavior";
import { finishTurn } from "../src/game/tactics/budget";
import { placeUnits } from "../src/game/tactics/formation";
import { startRound } from "../src/game/tactics/initiative";
import { declareIntent } from "../src/game/tactics/intent";
import { createMatch } from "../src/game/tactics/match";
import { outcome } from "../src/game/tactics/outcome";
import { paths } from "../src/game/tactics/path";
import { resolve } from "../src/game/tactics/resolve";
import { incoming, threatened } from "../src/game/tactics/threats";
import type { Cell, Intent, Match, Unit } from "../src/game/tactics/types";
import { Walk } from "../src/game/tactics/walk";

export type EnemyVariant = "base" | "anticipacion" | "coordinacion";

export type ResponseOpportunity = {
  intent: string;
  actor: string;
  victim: string;
  kind: "escape" | "cover";
  from: Cell;
  to: Cell;
  before: number;
  after: number;
};

export type VariantReport = {
  variant: EnemyVariant;
  seed: number;
  outcome: "win" | "lose" | "timeout";
  rounds: number;
  turns: number;
  enemyIntents: number;
  answerableIntents: number;
  unansweredIntents: number;
  opportunities: number;
  escapes: number;
  covers: number;
  damageToParty: number;
  damageToEnemies: number;
  partyHpLeft: number;
  partyHpMax: number;
  enemyHpLeft: number;
  enemyHpMax: number;
  discarded: boolean;
};

export type ExperimentReport = {
  seed: number;
  level: number;
  partyIds: string[];
  enemyIds: string[];
  enemyHp: { id: string; hp: number }[];
  variants: VariantReport[];
  retained: EnemyVariant[];
  discarded: EnemyVariant[];
};

export const T40_SEED = 143;
export const T40_PARTY_LEVEL = 4;
export const T40_MAX_ROUNDS = 24;
export const T40_PARTY_IDS = ["novato", "stiles", "don_verde"] as const;
export const T40_ENEMY_IDS = ["troll", "spambot", "clon"] as const;
export const T40_FORMATION = {
  hero: { x: 11, y: 7 },
  enemy: { x: 16, y: 6 },
} as const;
export const T40_VARIANTS: readonly EnemyVariant[] = ["base", "anticipacion", "coordinacion"];

function seededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function experimentState(): GameState {
  const members: Record<string, MemberState> = {};
  for (const id of T40_PARTY_IDS) {
    const def = memberDef(id);
    members[id] = {
      id,
      level: T40_PARTY_LEVEL,
      xp: 0,
      hp: maxHp(def, T40_PARTY_LEVEL),
      mp: maxMp(def, T40_PARTY_LEVEL),
    };
  }
  return {
    heroName: "Novato",
    members,
    order: [...T40_PARTY_IDS],
    items: {},
    karma: 0,
    flags: {},
    map: "lan",
    x: 15,
    y: 3,
    dir: "down",
    playtime: 0,
    settings: {
      battleMode: "wait",
      windowTheme: 0,
      music: 0,
      sfx: 0,
      reducedMotion: true,
    },
  };
}

/** Fixed 16x9 LAN board, party and enemy formation shared by every variant. */
export function createExperimentMatch(): Match {
  const board = makeBoard(mapDef("lan"), { x: 15, y: 3 });
  const match = createMatch(experimentState(), { enemies: [...T40_ENEMY_IDS] }, board);
  match.devices = [];
  const placed = placeUnits(match, T40_FORMATION.hero, T40_FORMATION.enemy);
  if (!placed) throw new Error("No se pudo colocar la formación T40");
  return match;
}

function attackOf(unit: Unit, intentName: string): EnemyAttack | null {
  const def = enemyDef(unit.id);
  return (
    def.attacks.find(
      (attack) => intentName === attack.name || intentName.endsWith(`: ${attack.name}`),
    ) ?? null
  );
}

function estimateDamage(unit: Unit, attack: EnemyAttack, target: Unit): number {
  const raw =
    attack.kind === "physical"
      ? unit.stats.fuerza * 2 + unit.level * 1.5
      : unit.stats.magia * 2.2 + unit.level * 1.5;
  const defense = attack.kind === "physical" ? target.stats.aguante : target.stats.defMagica;
  const mitigation = 60 / (60 + Math.max(0, defense) * 1.5);
  const base = raw * Math.max(0, attack.power) * mitigation;
  if (!Number.isFinite(base) || base <= 0) return 0;
  return Math.min(9999, Math.max(1, Math.round(base)));
}

function livingParty(m: Match): Unit[] {
  return m.units.filter((u) => u.side === "party" && u.hp > 0);
}

function focusTarget(m: Match): Unit | null {
  const party = livingParty(m);
  let best: Unit | null = null;
  for (const unit of party) {
    if (!best || unit.hp < best.hp) best = unit;
  }
  return best;
}

/**
 * Pure enemy plan for one round. The three variants only change decisions:
 * - base: `declareIntent` as is.
 * - anticipacion: `declareIntent` + `adapt` (isolated ally / corridor).
 * - coordinacion: anticipacion + focus fire on the living ally with lowest PV.
 * No HP, stat, encounter or source definition is modified.
 */
export function planIntents(m: Match, variant: EnemyVariant): Intent[] {
  const enemies = m.units.filter((u) => u.side === "enemy" && u.hp > 0);
  const planned = enemies.map((actor) => {
    const declared = declareIntent(m, actor);
    if (variant === "base") return declared;
    return adapt(m, actor, declared);
  });
  if (variant !== "coordinacion") return planned;
  const focus = focusTarget(m);
  if (!focus) return planned;
  return planned.map((intent) => {
    if (intent.target === null) return intent;
    const actor = enemies.find((u) => u.key === intent.actor);
    if (!actor) return intent;
    const attack = attackOf(actor, intent.name);
    if (!attack || attack.target !== "one") return intent;
    if (intent.target === focus.key) return intent;
    return {
      ...intent,
      target: focus.key,
      cells: [{ x: focus.x, y: focus.y }],
      damage: estimateDamage(actor, attack, focus),
    };
  });
}

function incomingAt(m: Match, intent: Intent, unit: Unit, cell: Cell): number {
  const moved: Unit = { ...unit, x: cell.x, y: cell.y };
  const probe: Match = {
    ...m,
    units: m.units.map((other) => (other.key === unit.key ? moved : other)),
  };
  return incoming(probe, intent, moved);
}

function totalIncomingAt(m: Match, unit: Unit, cell: Cell): number {
  let total = 0;
  for (const intent of m.intents) total += incomingAt(m, intent, unit, cell);
  return total;
}

/**
 * Useful responses to one announced intent, evaluated before any party
 * mutation. A threatened ally has a response when a legal move from `paths`
 * lowers its exact `incoming` damage; moving out of the area counts as
 * `escape` (0 damage) and moving behind cover counts as `cover`.
 */
export function responseOpportunities(m: Match, intent: Intent): ResponseOpportunity[] {
  const actor = m.units.find((u) => u.key === intent.actor && u.hp > 0);
  if (!actor) return [];
  const out: ResponseOpportunity[] = [];
  for (const victim of threatened(m, intent)) {
    const before = incoming(m, intent, victim);
    if (before <= 0) continue;
    let best: { cell: Cell; after: number } | null = null;
    for (const route of paths(m, victim)) {
      const destination = route.at(-1);
      if (!destination) continue;
      const after = incomingAt(m, intent, victim, destination);
      if (after < before && (!best || after < best.after)) {
        best = { cell: destination, after };
      }
    }
    if (best) {
      out.push({
        intent: intent.name,
        actor: intent.actor,
        victim: victim.key,
        kind: best.after === 0 ? "escape" : "cover",
        from: { x: victim.x, y: victim.y },
        to: best.cell,
        before,
        after: best.after,
      });
    }
  }
  return out;
}

function partyTurn(m: Match, unit: Unit, rng: Rng): void {
  const current = totalIncomingAt(m, unit, unit);
  if (current > 0) {
    let best: { route: Cell[]; total: number } | null = null;
    for (const route of paths(m, unit)) {
      const destination = route.at(-1);
      if (!destination) continue;
      const total = totalIncomingAt(m, unit, destination);
      if (total < current && (!best || total < best.total)) best = { route, total };
    }
    if (best) {
      const walk = new Walk(unit, best.route, true);
      walk.update(0);
    }
  }
  if (!unit.action) return;
  const target = lowestHpEnemy(m);
  if (!target) return;
  const hit = strike({
    attacker: unit.stats,
    level: unit.level,
    defender: target.stats,
    kind: "physical",
    power: 1,
    factor: 1,
    guard: 0,
    rng,
  });
  if (hit.miss || hit.amount <= 0) {
    unit.action = false;
    return;
  }
  if (!resolve(m, unit, null, [target], [hit.amount])) {
    throw new Error(`No se pudo resolver el ataque de ${unit.key}`);
  }
}

function lowestHpEnemy(m: Match): Unit | null {
  let best: Unit | null = null;
  for (const unit of m.units) {
    if (unit.side !== "enemy" || unit.hp <= 0) continue;
    if (!best || unit.hp < best.hp) best = unit;
  }
  return best;
}

function enemyTurn(m: Match, unit: Unit, rng: Rng): void {
  const intent = m.intents.find((i) => i.actor === unit.key);
  if (!intent) return;
  const attack = attackOf(unit, intent.name);
  if (!attack) return;
  const targets = threatened(m, intent);
  if (targets.length === 0) {
    unit.action = false;
    return;
  }
  const hitTargets: Unit[] = [];
  const amounts: number[] = [];
  for (const target of targets) {
    const hit = strike({
      attacker: unit.stats,
      level: unit.level,
      defender: target.stats,
      kind: attack.kind,
      power: attack.power,
      factor: 1,
      guard: 0,
      rng,
    });
    if (!hit.miss && hit.amount > 0) {
      hitTargets.push(target);
      amounts.push(hit.amount);
    }
  }
  if (hitTargets.length === 0) {
    unit.action = false;
    return;
  }
  if (!resolve(m, unit, null, hitTargets, amounts)) {
    throw new Error(`No se pudo resolver el ataque de ${unit.key}`);
  }
}

function hpTotals(m: Match): { party: number; enemy: number } {
  let party = 0;
  let enemy = 0;
  for (const unit of m.units) {
    const hp = Math.max(0, unit.hp);
    if (unit.side === "party") party += hp;
    else enemy += hp;
  }
  return { party, enemy };
}

export function runVariant(variant: EnemyVariant, seed = T40_SEED): VariantReport {
  const match = createExperimentMatch();
  const initial = hpTotals(match);
  const rng = seededRng(seed);
  let rounds = 0;
  let turns = 0;
  let enemyIntents = 0;
  let answerableIntents = 0;
  let unansweredIntents = 0;
  let opportunities = 0;
  let escapes = 0;
  let covers = 0;

  let result = outcome(match);
  while (result === null && rounds < T40_MAX_ROUNDS) {
    rounds++;
    match.round = rounds;
    startRound(match);
    match.intents = planIntents(match, variant);
    for (const intent of match.intents) {
      enemyIntents++;
      const responses = responseOpportunities(match, intent);
      if (responses.length > 0) {
        answerableIntents++;
        opportunities += responses.length;
        for (const response of responses) {
          if (response.kind === "escape") escapes++;
          else covers++;
        }
      } else {
        unansweredIntents++;
      }
    }
    let safety = 0;
    while (match.order.length > 0) {
      const key = match.order[0];
      if (!key) break;
      const unit = match.units.find((u) => u.key === key);
      if (!unit || unit.hp <= 0) {
        finishTurn(match);
        continue;
      }
      turns++;
      if (unit.side === "party") partyTurn(match, unit, rng);
      else enemyTurn(match, unit, rng);
      finishTurn(match);
      if (outcome(match)) break;
      safety++;
      if (safety > 100) throw new Error("Turnos sin avanzar en el experimento T40");
    }
    result = outcome(match);
  }

  const final = hpTotals(match);
  const outcomeLabel: VariantReport["outcome"] = result ?? "timeout";
  return {
    variant,
    seed,
    outcome: outcomeLabel,
    rounds,
    turns,
    enemyIntents,
    answerableIntents,
    unansweredIntents,
    opportunities,
    escapes,
    covers,
    damageToParty: initial.party - final.party,
    damageToEnemies: initial.enemy - final.enemy,
    partyHpLeft: final.party,
    partyHpMax: initial.party,
    enemyHpLeft: final.enemy,
    enemyHpMax: initial.enemy,
    discarded: opportunities === 0,
  };
}

export function runExperiment(): ExperimentReport {
  const variants = T40_VARIANTS.map((variant) => runVariant(variant, T40_SEED));
  return {
    seed: T40_SEED,
    level: T40_PARTY_LEVEL,
    partyIds: [...T40_PARTY_IDS],
    enemyIds: [...T40_ENEMY_IDS],
    enemyHp: T40_ENEMY_IDS.map((id) => ({ id, hp: enemyDef(id).hp })),
    variants,
    retained: variants.filter((v) => !v.discarded).map((v) => v.variant),
    discarded: variants.filter((v) => v.discarded).map((v) => v.variant),
  };
}

function snapshot(m: Match): string {
  return JSON.stringify(m);
}

test("T40: la experimentación usa la misma formación, semilla y PV por defecto", () => {
  const first = createExperimentMatch();
  const second = createExperimentMatch();
  expect(snapshot(first)).toBe(snapshot(second));
  expect(first.board.width).toBe(16);
  expect(first.board.height).toBe(9);
  expect(first.round).toBe(1);
  for (const enemy of first.units.filter((u) => u.side === "enemy")) {
    expect(enemy.hp).toBe(enemyDef(enemy.id).hp);
    expect(enemy.maxHp).toBe(enemyDef(enemy.id).hp);
    expect(enemy.x).toBeGreaterThanOrEqual(first.board.left);
    expect(enemy.x).toBeLessThan(first.board.left + first.board.width);
    expect(enemy.y).toBeGreaterThanOrEqual(first.board.top);
    expect(enemy.y).toBeLessThan(first.board.top + first.board.height);
  }
  expect(T40_SEED).toBe(143);
});

test("T40: las tres variantes son deterministas y comparan la misma semilla", () => {
  for (const variant of T40_VARIANTS) {
    const a = runVariant(variant, T40_SEED);
    const b = runVariant(variant, T40_SEED);
    expect(a).toEqual(b);
    expect(a.seed).toBe(T40_SEED);
    expect(a.enemyHpMax).toBe(70 + 30 + 60);
    expect(a.partyHpMax).toBeGreaterThan(0);
    expect(a.rounds).toBeGreaterThan(0);
    expect(a.rounds).toBeLessThanOrEqual(T40_MAX_ROUNDS);
    expect(a.opportunities).toBeGreaterThanOrEqual(0);
    expect(a.damageToParty).toBeGreaterThanOrEqual(0);
    expect(a.damageToEnemies).toBeGreaterThanOrEqual(0);
  }
});

test("T40: planificar y medir respuestas no muta el Match ni las definiciones", () => {
  const m = createExperimentMatch();
  const before = snapshot(m);
  const enemyStats = enemyDef("troll").stats;
  const statsBefore = JSON.stringify(enemyStats);
  const planned = planIntents(m, "coordinacion");
  for (const intent of planned) responseOpportunities(m, intent);
  expect(snapshot(m)).toBe(before);
  expect(JSON.stringify(enemyDef("troll").stats)).toBe(statsBefore);
  expect(enemyDef("troll").hp).toBe(70);
  expect(ENEMIES["spambot"]?.hp).toBe(30);
  expect(ENEMIES["clon"]?.hp).toBe(60);
});

test("T40: cada variante aplica sus decisiones sin cambiar PV ni estadísticas enemigas", () => {
  const m = createExperimentMatch();
  const enemies = m.units.filter((u) => u.side === "enemy");
  for (const enemy of enemies) {
    const def = enemyDef(enemy.id);
    expect(enemy.hp).toBe(def.hp);
    expect(enemy.maxHp).toBe(def.hp);
    expect(enemy.stats).toEqual(def.stats);
  }
  for (const enemy of enemies) {
    const declared = declareIntent(m, enemy);
    const base = planIntents(m, "base").find((i) => i.actor === enemy.key);
    expect(base).toEqual(declared);
    const anticipated = planIntents(m, "anticipacion").find((i) => i.actor === enemy.key);
    expect(anticipated).toEqual(adapt(m, enemy, declared));
  }
  const coordinated = planIntents(m, "coordinacion");
  const singleTargets = coordinated.filter((intent) => intent.target !== null);
  if (singleTargets.length > 0) {
    const unique = new Set(singleTargets.map((intent) => intent.target));
    expect(unique.size).toBe(1);
    const focusKey = [...unique][0];
    const focus = m.units.find((u) => u.key === focusKey);
    expect(focus?.side).toBe("party");
    expect(focus?.hp).toBe(Math.min(...livingParty(m).map((u) => u.hp)));
  }
  expect(snapshot(m)).toBe(snapshot(createExperimentMatch()));
});

test("T40: registra duración, daño y oportunidades de respuesta en las tres variantes", () => {
  const report = runExperiment();
  expect(report.variants.map((v) => v.variant)).toEqual([...T40_VARIANTS]);
  expect(report.retained).toEqual(
    report.variants.filter((v) => v.opportunities > 0).map((v) => v.variant),
  );
  expect(report.discarded).toEqual(
    report.variants.filter((v) => v.opportunities === 0).map((v) => v.variant),
  );
  for (const row of report.variants) {
    expect(row.discarded).toBe(row.opportunities === 0);
    expect(row.answerableIntents + row.unansweredIntents).toBe(row.enemyIntents);
    expect(row.escapes + row.covers).toBe(row.opportunities);
    expect(row.partyHpLeft).toBe(row.partyHpMax - row.damageToParty);
    expect(row.enemyHpLeft).toBe(row.enemyHpMax - row.damageToEnemies);
    expect(["win", "lose", "timeout"]).toContain(row.outcome);
  }
  if (process.env["T40_REPORT"] === "1") console.log(JSON.stringify(report, null, 2));
});
