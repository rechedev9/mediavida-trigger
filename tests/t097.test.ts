import { describe, expect, spyOn, test } from "bun:test";
import { enemyDef } from "../src/data/enemies";
import { enemyTurn, plan } from "../src/game/tactics/enemies";
import { memberDef } from "../src/data/party";
import { techDef } from "../src/data/techs";
import type { TechDef } from "../src/data/types";
import { maxHp, maxMp } from "../src/game/combat";
import { joinParty, newGame, type GameState } from "../src/game/state";
import { finishTurn, spendSteps } from "../src/game/tactics/budget";
import { techRange } from "../src/game/tactics/catalog";
import { effect } from "../src/game/tactics/effect";
import { placeUnits } from "../src/game/tactics/formation";
import { startRound } from "../src/game/tactics/initiative";
import { createMatch } from "../src/game/tactics/match";
import { outcome } from "../src/game/tactics/outcome";
import { paths } from "../src/game/tactics/path";
import { inRange } from "../src/game/tactics/range";
import { resolve } from "../src/game/tactics/resolve";
import { distance, type Board, type Cell, type Match, type Unit } from "../src/game/tactics/types";

// T97: simulación headless con semillas adversas. No importa scene.ts ni
// módulos de dibujo: usa solo reglas deterministas de tácticas y datos.

const BOARD_LEFT = 10;
const BOARD_TOP = 20;
const BOARD_WIDTH = 16;
const BOARD_HEIGHT = 9;

type BoardKind = "floor" | "wall";
type DefeatCause = "hp" | "mp" | "resistant";
type SimulationStatus = "win" | "lose" | "blocked" | "loop";

type Scenario = {
  id: string;
  party: string[];
  level: number;
  hpFraction: number;
  mpFraction: number;
  enemies: string[];
  seed: number;
  maxRounds: number;
  board: BoardKind;
};

type SimulationResult = {
  scenarioId: string;
  seed: number;
  status: SimulationStatus;
  cause: DefeatCause | null;
  reason: string;
  rounds: number;
  actions: string[];
  traceHash: string;
  violations: string[];
  mpSpent: number;
  mpBlocked: number;
  partyMpAtEnd: number;
  enemyHpRatio: number;
  resistantAlive: boolean;
};

type RunContext = {
  actions: string[];
  violations: string[];
  mpSpent: number;
  mpBlocked: number;
};

type Candidate = {
  tech: TechDef | null;
  targets: Unit[];
  amounts: number[];
  score: number;
  label: string;
};

const SEEDS = [1, 7, 25, 97, 250];

const BASE_SCENARIOS: Omit<Scenario, "seed">[] = [
  {
    id: "vida-baja-solo",
    party: ["novato"],
    level: 2,
    hpFraction: 0.1,
    mpFraction: 1,
    enemies: ["troll"],
    maxRounds: 20,
    board: "floor",
  },
  {
    id: "vida-baja-grupo",
    party: ["novato", "stiles", "tute07011988"],
    level: 3,
    hpFraction: 0.12,
    mpFraction: 1,
    enemies: ["troll", "spambot"],
    maxRounds: 20,
    board: "floor",
  },
  {
    id: "sin-pm",
    party: ["novato", "stiles"],
    level: 2,
    hpFraction: 0.6,
    mpFraction: 0,
    enemies: ["reporton"],
    maxRounds: 20,
    board: "floor",
  },
  {
    id: "rival-resistente",
    party: ["novato", "stiles"],
    level: 4,
    hpFraction: 1,
    mpFraction: 1,
    enemies: ["lagvos"],
    maxRounds: 20,
    board: "floor",
  },
  {
    id: "composicion-mixta",
    party: ["stiles", "don_verde", "tute07011988"],
    level: 4,
    hpFraction: 0.5,
    mpFraction: 0.5,
    enemies: ["spambot", "clon"],
    maxRounds: 20,
    board: "floor",
  },
  {
    id: "composicion-ligera",
    party: ["cryoned", "mystee"],
    level: 4,
    hpFraction: 0.7,
    mpFraction: 0.7,
    enemies: ["spambot", "troll"],
    maxRounds: 20,
    board: "floor",
  },
  {
    id: "bucle-muro",
    party: ["novato"],
    level: 5,
    hpFraction: 1,
    mpFraction: 1,
    enemies: ["troll"],
    maxRounds: 20,
    board: "wall",
  },
];

const SCENARIOS: Scenario[] = BASE_SCENARIOS.flatMap((base) =>
  SEEDS.map((seed) => ({ ...base, seed })),
);

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}

function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
}

function buildBoard(kind: BoardKind): Board {
  return {
    left: BOARD_LEFT,
    top: BOARD_TOP,
    width: BOARD_WIDTH,
    height: BOARD_HEIGHT,
    terrain(p) {
      if (
        p.x < BOARD_LEFT ||
        p.x >= BOARD_LEFT + BOARD_WIDTH ||
        p.y < BOARD_TOP ||
        p.y >= BOARD_TOP + BOARD_HEIGHT
      ) {
        return "wall";
      }
      if (kind === "wall" && p.x === BOARD_LEFT + 10) return "wall";
      return "floor";
    },
  };
}

function makePartyState(scenario: Scenario): GameState {
  const state = newGame();
  state.members = {};
  state.order = [];
  for (const id of scenario.party) joinParty(state, id);
  for (const id of state.order) {
    const def = memberDef(id);
    const hp = Math.max(1, Math.round(maxHp(def, scenario.level) * scenario.hpFraction));
    const mp = Math.max(0, Math.round(maxMp(def, scenario.level) * scenario.mpFraction));
    state.members[id] = { id, level: scenario.level, xp: 0, hp, mp };
  }
  return state;
}

function prepareMatch(scenario: Scenario): { match: Match | null; reason: string } {
  const state = makePartyState(scenario);
  const board = buildBoard(scenario.board);
  const match = createMatch(state, { enemies: [...scenario.enemies] }, board);
  const placed =
    scenario.board === "wall"
      ? placeUnits(
          match,
          { x: BOARD_LEFT + 2, y: BOARD_TOP + 4 },
          { x: BOARD_LEFT + 12, y: BOARD_TOP + 4 },
        )
      : placeUnits(
          match,
          { x: BOARD_LEFT + 8, y: BOARD_TOP + 8 },
          { x: BOARD_LEFT + 8, y: BOARD_TOP + 3 },
        );
  if (!placed) return { match: null, reason: "colocacion-imposible" };
  return { match, reason: "" };
}

function findUnit(m: Match, key: string): Unit | null {
  return m.units.find((unit) => unit.key === key) ?? null;
}

function living(m: Match, side: Unit["side"]): Unit[] {
  return m.units.filter((unit) => unit.side === side && Number.isFinite(unit.hp) && unit.hp > 0);
}

function fingerprint(m: Match): string {
  const units = m.units
    .map((u) =>
      [
        u.key,
        u.id,
        u.side,
        u.x,
        u.y,
        u.hp,
        u.mp,
        u.steps,
        u.action ? 1 : 0,
        u.bonus ? 1 : 0,
        u.reaction ? 1 : 0,
        u.reserved ? 1 : 0,
      ].join(":"),
    )
    .join("|");
  const flags = Object.keys(m.flags)
    .toSorted()
    .map((key) => `${key}=${m.flags[key]}`)
    .join(",");
  return `${units}#${flags}`;
}

function checkInvariants(m: Match): string[] {
  const issues: string[] = [];
  const occupied = new Map<string, string>();
  for (const unit of m.units) {
    if (!Number.isFinite(unit.hp) || unit.hp < 0) issues.push(`${unit.key}:hp-invalido`);
    if (!Number.isFinite(unit.mp) || unit.mp < 0) issues.push(`${unit.key}:mp-invalido`);
    if (!Number.isFinite(unit.x) || !Number.isFinite(unit.y)) {
      issues.push(`${unit.key}:posicion-invalida`);
      continue;
    }
    if (
      unit.x < m.board.left ||
      unit.x >= m.board.left + m.board.width ||
      unit.y < m.board.top ||
      unit.y >= m.board.top + m.board.height
    ) {
      issues.push(`${unit.key}:fuera-del-tablero`);
    } else if (unit.hp > 0 && m.board.terrain(unit) === "wall") {
      issues.push(`${unit.key}:sobre-muro`);
    }
    if (unit.hp > 0) {
      const cell = `${unit.x},${unit.y}`;
      const other = occupied.get(cell);
      if (other) issues.push(`${unit.key}:casilla-ocupada-por-${other}`);
      else occupied.set(cell, unit.key);
    }
  }
  const seen = new Set<string>();
  for (const key of m.order) {
    if (seen.has(key)) issues.push(`orden-duplicado:${key}`);
    seen.add(key);
    const unit = findUnit(m, key);
    if (!unit) issues.push(`orden-ausente:${key}`);
    else if (unit.hp <= 0) issues.push(`orden-caido:${key}`);
  }
  if (!Number.isInteger(m.round) || m.round < 1) issues.push("ronda-invalida");
  return issues;
}

function addAttack(candidates: Candidate[], m: Match, actor: Unit, tech: TechDef | null): void {
  const range = tech ? techRange(tech) : 1;
  const enemies = living(m, "enemy");
  if (enemies.length === 0) return;

  if (tech && tech.target === "enemies") {
    const targets = enemies.filter((enemy) => inRange(m.board, actor, enemy, range));
    if (targets.length === 0) return;
    const amounts = targets.map((enemy) => effect(actor, enemy, tech));
    candidates.push({
      tech,
      targets,
      amounts,
      score: amounts.reduce((sum, amount) => sum + amount, 0),
      label: tech.id,
    });
    return;
  }

  for (const enemy of enemies) {
    if (!inRange(m.board, actor, enemy, range)) continue;
    const amount = effect(actor, enemy, tech);
    candidates.push({
      tech,
      targets: [enemy],
      amounts: [amount],
      score: amount,
      label: tech ? `${tech.id}>${enemy.key}` : `atacar>${enemy.key}`,
    });
  }
}

function addSupport(candidates: Candidate[], m: Match, actor: Unit, tech: TechDef): void {
  const range = techRange(tech);
  if (tech.kind === "heal") {
    const wounded = living(m, "party").filter(
      (ally) => ally.hp < ally.maxHp && inRange(m.board, actor, ally, range),
    );
    if (wounded.length === 0) return;
    if (tech.target === "allies") {
      const amounts = wounded.map((ally) => effect(actor, ally, tech));
      candidates.push({
        tech,
        targets: wounded,
        amounts,
        score: amounts.reduce((sum, amount) => sum + amount, 0),
        label: tech.id,
      });
      return;
    }
    for (const ally of wounded) {
      const amount = effect(actor, ally, tech);
      candidates.push({
        tech,
        targets: [ally],
        amounts: [amount],
        score: amount,
        label: `${tech.id}>${ally.key}`,
      });
    }
    return;
  }

  if (tech.kind === "revive") {
    const fallen = m.units.filter(
      (ally) => ally.side === "party" && ally.hp <= 0 && inRange(m.board, actor, ally, range),
    );
    for (const ally of fallen) {
      const amount = effect(actor, ally, tech);
      candidates.push({
        tech,
        targets: [ally],
        amounts: [amount],
        score: amount,
        label: `${tech.id}>${ally.key}`,
      });
    }
    return;
  }

  if (tech.kind === "buff") {
    const allies = living(m, "party").filter((ally) => inRange(m.board, actor, ally, range));
    if (allies.length === 0) return;
    if (tech.target === "allies") {
      const amounts = allies.map((ally) => effect(actor, ally, tech));
      candidates.push({
        tech,
        targets: allies,
        amounts,
        score: 1,
        label: tech.id,
      });
      return;
    }
    for (const ally of allies) {
      const amount = effect(actor, ally, tech);
      candidates.push({
        tech,
        targets: [ally],
        amounts: [amount],
        score: 1,
        label: `${tech.id}>${ally.key}`,
      });
    }
  }
}

function collectCandidates(m: Match, actor: Unit, ctx: RunContext): Candidate[] {
  const candidates: Candidate[] = [];
  const def = memberDef(actor.id);
  let mpBlocked = false;
  for (const entry of def.techs) {
    if (entry.level > actor.level) continue;
    const tech = techDef(entry.id);
    if (!tech) continue;
    if (tech.users.length !== 1 || tech.users[0] !== actor.id) continue;
    if (tech.minLevel > actor.level) continue;
    if (actor.mp < tech.mp) {
      mpBlocked = true;
      continue;
    }
    if (tech.kind === "heal" || tech.kind === "revive" || tech.kind === "buff") {
      addSupport(candidates, m, actor, tech);
    } else {
      addAttack(candidates, m, actor, tech);
    }
  }
  if (mpBlocked && actor.action) ctx.mpBlocked += 1;
  addAttack(candidates, m, actor, null);
  return candidates;
}

function nearestEnemy(m: Match, actor: Unit): Unit | null {
  let best: Unit | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const enemy of living(m, "enemy")) {
    const d = distance(actor, enemy);
    if (d < bestDistance) {
      best = enemy;
      bestDistance = d;
    }
  }
  return best;
}

function moveToward(m: Match, actor: Unit): Cell | null {
  const target = nearestEnemy(m, actor);
  if (!target) return null;
  const currentDistance = distance(actor, target);
  let destination: Cell | null = null;
  let bestDistance = currentDistance;
  let bestLength = Number.POSITIVE_INFINITY;
  for (const route of paths(m, actor)) {
    const end = route.at(-1);
    if (!end) continue;
    const d = distance(end, target);
    const closer = d < bestDistance;
    const tie = d === bestDistance && bestDistance < currentDistance && route.length < bestLength;
    if (!closer && !tie) continue;
    bestDistance = d;
    bestLength = route.length;
    destination = { x: end.x, y: end.y };
  }
  if (!destination) return null;
  if (!spendSteps(actor, bestLength)) return null;
  actor.x = destination.x;
  actor.y = destination.y;
  return destination;
}

function playPartyTurn(m: Match, actor: Unit, rng: () => number, ctx: RunContext): void {
  if (!actor.action || actor.hp <= 0) return;
  let candidates = collectCandidates(m, actor, ctx);
  if (candidates.length === 0) {
    const destination = moveToward(m, actor);
    if (!destination) return;
    ctx.actions.push(`${actor.key}:mover:${destination.x},${destination.y}`);
    candidates = collectCandidates(m, actor, ctx);
  }
  if (candidates.length === 0) return;

  candidates.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  const width = Math.min(3, candidates.length);
  const index = Math.min(width - 1, Math.floor(rng() * width));
  const chosen = candidates[index];
  if (!chosen) return;

  const targetKeys = chosen.targets.map((target) => target.key).join(",");
  if (!resolve(m, actor, chosen.tech, chosen.targets, chosen.amounts)) {
    ctx.violations.push(`resolve-fallo:${actor.key}:${chosen.label}`);
    return;
  }
  if (chosen.tech) ctx.mpSpent += chosen.tech.mp;
  ctx.actions.push(`${actor.key}:${chosen.label}->${targetKeys}`);
}

function startRoundOf(m: Match): void {
  for (const unit of m.units) unit.reserved = false;
  startRound(m);
  plan(m);
}

function buildResult(
  scenario: Scenario,
  status: SimulationStatus,
  cause: DefeatCause | null,
  reason: string,
  rounds: number,
  ctx: RunContext,
  match: Match | null,
  violations: string[],
): SimulationResult {
  if (!match) {
    return {
      scenarioId: scenario.id,
      seed: scenario.seed,
      status,
      cause,
      reason,
      rounds,
      actions: [...ctx.actions],
      traceHash: hashText(`${scenario.id}:${scenario.seed}:${reason}`),
      violations,
      mpSpent: ctx.mpSpent,
      mpBlocked: ctx.mpBlocked,
      partyMpAtEnd: 0,
      enemyHpRatio: 0,
      resistantAlive: false,
    };
  }

  const enemies = match.units.filter((unit) => unit.side === "enemy");
  const totalEnemyHp = enemies.reduce((sum, unit) => sum + unit.maxHp, 0);
  const currentEnemyHp = enemies.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0);
  const enemyHpRatio = totalEnemyHp > 0 ? currentEnemyHp / totalEnemyHp : 0;
  const resistantAlive = living(match, "enemy").some((unit) => {
    const def = enemyDef(unit.id);
    return def.resist.length > 0 || def.absorb.length > 0 || def.boss;
  });
  const partyMpAtEnd = match.units
    .filter((unit) => unit.side === "party")
    .reduce((sum, unit) => sum + Math.max(0, unit.mp), 0);

  return {
    scenarioId: scenario.id,
    seed: scenario.seed,
    status,
    cause,
    reason,
    rounds,
    actions: [...ctx.actions],
    traceHash: hashText(`${ctx.actions.join("|")}#${fingerprint(match)}`),
    violations,
    mpSpent: ctx.mpSpent,
    mpBlocked: ctx.mpBlocked,
    partyMpAtEnd,
    enemyHpRatio,
    resistantAlive,
  };
}

function simulate(scenario: Scenario): SimulationResult {
  const ctx: RunContext = {
    actions: [],
    violations: [],
    mpSpent: 0,
    mpBlocked: 0,
  };
  const prepared = prepareMatch(scenario);
  if (!prepared.match) {
    return buildResult(scenario, "blocked", null, prepared.reason, 0, ctx, null, ctx.violations);
  }

  const match = prepared.match;
  const rng = seeded(scenario.seed);
  const seen = new Map<string, number>();
  let roundsPlayed = 0;
  let status: SimulationStatus | null = null;
  let reason = "";
  let totalSteps = 0;
  const maxSteps = scenario.maxRounds * (match.units.length * 4 + 8) * 2 + 16;

  match.round = 1;
  while (status === null) {
    if (match.round > scenario.maxRounds) {
      status = "blocked";
      reason = "limite-rondas";
      break;
    }

    const boundary = fingerprint(match);
    const previousRound = seen.get(boundary);
    if (previousRound !== undefined) {
      status = "loop";
      reason = `estado-repetido:ronda-${previousRound}`;
      ctx.actions.push(`ronda:${match.round}:igual-a:${previousRound}`);
      break;
    }
    seen.set(boundary, match.round);

    startRoundOf(match);
    const roundResult = outcome(match);
    if (roundResult === "win" || roundResult === "lose") {
      status = roundResult;
      reason = roundResult === "win" ? "victoria" : "derrota";
      break;
    }

    let guard = 0;
    const maxTurnSteps = match.units.length * 4 + 8;
    while (match.order.length > 0 && guard < maxTurnSteps) {
      guard += 1;
      totalSteps += 1;
      if (totalSteps > maxSteps) {
        status = "loop";
        reason = "pasos-maximos";
        break;
      }
      const key = match.order[0];
      if (key === undefined) break;
      const actor = findUnit(match, key);
      if (!actor || actor.hp <= 0) {
        finishTurn(match);
        continue;
      }

      if (actor.side === "enemy") {
        const intent = match.intents.find((entry) => entry.actor === actor.key);
        ctx.actions.push(`${actor.key}:enemigo:${intent ? intent.name : "sin-intencion"}`);
        enemyTurn(match, actor);
        finishTurn(match);
      } else {
        playPartyTurn(match, actor, rng, ctx);
        finishTurn(match);
      }

      const after = outcome(match);
      if (after === "win" || after === "lose") {
        status = after;
        reason = after === "win" ? "victoria" : "derrota";
        break;
      }

      const issues = checkInvariants(match);
      if (issues.length > 0) {
        for (const issue of issues) {
          if (ctx.violations.length < 20) ctx.violations.push(issue);
        }
        status = "blocked";
        reason = `invariante:${issues[0] ?? "desconocida"}`;
        break;
      }
    }

    if (status !== null) break;
    if (guard >= maxTurnSteps) {
      ctx.actions.push(`ronda:${match.round}:turnos-maximos`);
      status = "loop";
      reason = "turnos-maximos";
      break;
    }
    roundsPlayed += 1;
    match.round += 1;
  }

  let cause: DefeatCause | null = null;
  if (status === "lose") {
    const enemies = match.units.filter((unit) => unit.side === "enemy");
    const totalEnemyHp = enemies.reduce((sum, unit) => sum + unit.maxHp, 0);
    const currentEnemyHp = enemies.reduce((sum, unit) => sum + Math.max(0, unit.hp), 0);
    const enemyHpRatio = totalEnemyHp > 0 ? currentEnemyHp / totalEnemyHp : 0;
    const resistantAlive = living(match, "enemy").some((unit) => {
      const def = enemyDef(unit.id);
      return def.resist.length > 0 || def.absorb.length > 0 || def.boss;
    });
    const partyMpAtEnd = match.units
      .filter((unit) => unit.side === "party")
      .reduce((sum, unit) => sum + Math.max(0, unit.mp), 0);
    if (resistantAlive && enemyHpRatio > 0.5) cause = "resistant";
    else if (ctx.mpBlocked > 0 && partyMpAtEnd === 0) cause = "mp";
    else cause = "hp";
  }

  return buildResult(scenario, status, cause, reason, roundsPlayed, ctx, match, ctx.violations);
}

function failureReport(result: SimulationResult): string {
  return [
    `semilla=${result.seed}`,
    `escenario=${result.scenarioId}`,
    `estado=${result.status}`,
    `causa=${result.cause ?? "ninguna"}`,
    `motivo=${result.reason}`,
    `acciones=${result.actions.join(" > ")}`,
  ].join(" ");
}

function scenarioById(id: string, seed: number): Scenario {
  const base = BASE_SCENARIOS.find((candidate) => candidate.id === id);
  if (!base) throw new Error(`Escenario desconocido: ${id}`);
  return { ...base, seed };
}

describe("T97 simulación de grupos y semillas adversas", () => {
  test("las semillas son reproducibles y no se cambian a posteriori", () => {
    const random = spyOn(Math, "random").mockImplementation(() => {
      throw new Error("La simulación no debe usar Math.random");
    });
    try {
      for (const scenario of SCENARIOS) {
        const before = structuredClone(scenario);
        const first = simulate(scenario);
        const second = simulate(scenario);
        expect(scenario).toEqual(before);
        expect(first.seed).toBe(scenario.seed);
        expect(first).toEqual(second);
        expect(first.actions).toEqual(second.actions);
        expect(first.traceHash).toBe(second.traceHash);
        expect(first.violations).toEqual([]);
        expect(first.actions.length).toBeGreaterThan(0);
        if (first.status === "lose" || first.status === "loop") {
          const report = failureReport(first);
          expect(report).toContain(`semilla=${scenario.seed}`);
          expect(report).toContain(`escenario=${scenario.id}`);
          const replay = simulate({ ...scenario, seed: first.seed });
          expect(failureReport(replay)).toBe(report);
        }
      }
    } finally {
      random.mockRestore();
    }
  });

  test("registra derrotas separando poca vida, escasez de PM y rival resistente", () => {
    const causes = new Map<string, DefeatCause | null>();
    for (const id of ["vida-baja-solo", "sin-pm", "rival-resistente"]) {
      for (const seed of SEEDS) {
        const result = simulate(scenarioById(id, seed));
        causes.set(id, result.cause);
        expect(result.status).toBe("lose");
        expect(result.cause).not.toBeNull();
        expect(result.violations).toEqual([]);
        expect(failureReport(result)).toContain(`causa=${result.cause ?? "ninguna"}`);
      }
    }
    expect(causes.get("vida-baja-solo")).toBe("hp");
    expect(causes.get("sin-pm")).toBe("mp");
    expect(causes.get("rival-resistente")).toBe("resistant");
  });

  test("separa bloqueos y bucles de las derrotas normales", () => {
    const loop = simulate(scenarioById("bucle-muro", 97));
    expect(loop.status).toBe("loop");
    expect(loop.cause).toBeNull();
    expect(loop.reason).toContain("estado-repetido");
    expect(loop.violations).toEqual([]);

    const blocked = simulate({
      ...scenarioById("composicion-mixta", 25),
      maxRounds: 1,
    });
    expect(blocked.status).toBe("blocked");
    expect(blocked.cause).toBeNull();
    expect(blocked.reason).toBe("limite-rondas");
    expect(blocked.violations).toEqual([]);

    const lose = simulate(scenarioById("vida-baja-solo", 1));
    expect(lose.status).toBe("lose");
    expect(lose.cause).toBe("hp");
    expect(lose.reason).toBe("derrota");
  });

  test("cruza composiciones de uno a tres aliados con recursos y rivales distintos", () => {
    const compositions = new Set<string>();
    const statuses = new Set<SimulationStatus>();
    let wins = 0;
    let loses = 0;
    for (const scenario of SCENARIOS) {
      compositions.add(scenario.party.toSorted().join("+"));
      const result = simulate(scenario);
      statuses.add(result.status);
      if (result.status === "win") wins += 1;
      if (result.status === "lose") loses += 1;
      if (result.status !== "lose") expect(result.cause).toBeNull();
      if (result.status === "lose") {
        expect(result.cause === "hp" || result.cause === "mp" || result.cause === "resistant").toBe(
          true,
        );
      }
      expect(result.rounds).toBeLessThanOrEqual(scenario.maxRounds);
      expect(result.violations).toEqual([]);
      expect(result.traceHash).toMatch(/^[0-9a-f]{8}$/);
    }
    expect(compositions.size).toBeGreaterThanOrEqual(5);
    expect(statuses.has("win")).toBe(true);
    expect(statuses.has("lose")).toBe(true);
    expect(statuses.has("loop")).toBe(true);
    expect(wins + loses).toBeGreaterThan(0);
  });
});
